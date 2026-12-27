import {act, screen, waitFor} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import PayfirmaIframeTransaction from "merrco-payfirma-simple-pay-module";
import {vi} from "vitest";
import {
	completeCustomer,
	completeShippingAddress,
	deliveryService,
	orderWith,
	pickupService,
	stepperWith,
	totalWith,
} from "../../__tests__/checkoutPageTestUtils";
import {
	renderCheckout,
	stubCheckoutApi,
	type CheckoutApiHandler,
} from "../../__tests__/checkoutTestHarness";
import {CREDIT_CARD_PAYMENT_METHOD, PAY_IN_STORE_PAYMENT_METHOD} from "../../constants";
import {setLocalStorageCheckoutData} from "../../hooks/checkoutData";
import {getCheckoutStepWarning} from "../../lib/checkoutGuards";
import type {TOnThankYouPage} from "../../redux/reducers/app";
import {TCheckoutStep} from "../../types/common";
import type {IOrderWithCustmAttr, IPaymentMethod} from "../../types/Order";
import {loadPayHQ} from "./PayHQ/loadPayHQ";
import PaymentMethodForm from "./PaymentMethodForm";

const PAID_AT = "2026-05-23T12:00:00.000Z";

const COMPLETION_FAILED = "Unable to complete your order. Please try again.";

const creditCardMethod: IPaymentMethod = {
	payment_method_id: CREDIT_CARD_PAYMENT_METHOD,
	title: "Credit Card",
};

const payInStoreMethod: IPaymentMethod = {
	payment_method_id: PAY_IN_STORE_PAYMENT_METHOD,
	title: "Pay in store",
};

const makeCustomer = (overrides: Parameters<typeof completeCustomer>[0] = {}) =>
	completeCustomer({addresses: [completeShippingAddress()], ...overrides});

const makeOrder = (overrides: Partial<IOrderWithCustmAttr> = {}) => orderWith({
	payment_method_id: CREDIT_CARD_PAYMENT_METHOD,
	service_total_price: "0.00",
	total_price: "100.00",
	tax_amount: "0.00",
	tip: "0.00",
	services: [pickupService()],
	customer: makeCustomer(),
	...overrides,
});

const freshDeliveryQuote = () => ({
	deliveryQuote: {fee: "6.00", zoneLabel: "Naramata", quotedAt: Date.now()},
});

const total = totalWith({
	price: "100.00",
	itemsSubTotal: {price: "100.00", qty: 1},
});

const saveOrder = (order: IOrderWithCustmAttr) => setLocalStorageCheckoutData({order, total});

const approveSale: CheckoutApiHandler = () => Response.json({success: true, paidAt: PAID_AT});

const setup = ({
	order = makeOrder(),
	paymentMethods = [creditCardMethod],
	payfirmaSale = vi.fn<CheckoutApiHandler>(approveSale),
	onThankYouPage = vi.fn<TOnThankYouPage>(async () => {}),
}: {
	order?: IOrderWithCustmAttr | null;
	paymentMethods?: IPaymentMethod[];
	payfirmaSale?: ReturnType<typeof vi.fn<CheckoutApiHandler>>;
	onThankYouPage?: ReturnType<typeof vi.fn<TOnThankYouPage>>;
} = {}) => {
	const checkoutOrder = order ?? undefined;
	stubCheckoutApi({"/api/payfirmaSale": payfirmaSale});
	setLocalStorageCheckoutData({order: checkoutOrder, total});

	const {store} = renderCheckout(<PaymentMethodForm paymentPage={{paymentMethods}} />, {
		app: {
			order: checkoutOrder,
			total,
			items: [],
			stepper: stepperWith({
				currentStep: TCheckoutStep.paymentMethod,
				filledSteps: [TCheckoutStep.contactInfo, TCheckoutStep.shippingAddress],
			}),
		},
		config: {onThankYouPage},
	});

	const expectRedirectedTo = async (step: TCheckoutStep) => {
		await waitFor(() => expect(store.getState().app.stepper?.currentStep).toBe(step));
		expect(store.getState().app.stepWarning).toEqual(getCheckoutStepWarning(step));
	};

	return {store, payfirmaSale, onThankYouPage, expectRedirectedTo};
};

const setupUser = () => userEvent.setup({advanceTimers: vi.advanceTimersByTime});

// Runs a second of pending timers first, so a late duplicate completion is counted too.
const expectCompletionAttempts = async (
	onThankYouPage: ReturnType<typeof vi.fn<TOnThankYouPage>>,
	attempts: number,
) => {
	await act(() => vi.advanceTimersByTimeAsync(1000));
	expect(onThankYouPage).toHaveBeenCalledTimes(attempts);
};

const findCardForm = () => screen.findByRole("heading", {name: "Payment details"});

const payButton = () => screen.getByRole("button", {name: "Pay and complete order"});

const completeButton = () => screen.getByRole("button", {name: "Complete order"});

const completedOrder = (order: Partial<IOrderWithCustmAttr> = {}) => expect.objectContaining({
	order: expect.objectContaining({
		...order,
		custom_attrs: expect.objectContaining({checkoutCompleted: true}),
	}),
});

describe("PaymentMethodForm shared PayHQ submit button", () => {
	// The first import of the card form can outlast Testing Library's one-second wait.
	beforeAll(() => loadPayHQ());

	beforeEach(() => {
		vi.useFakeTimers({shouldAdvanceTime: true});
		Element.prototype.scrollIntoView = vi.fn();
		vi.spyOn(PayfirmaIframeTransaction.prototype, "getPaymentToken")
			.mockResolvedValue({payment_token: "card-token"});
	});

	afterEach(() => {
		vi.useRealTimers();
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
		localStorage.clear();
		Reflect.deleteProperty(Element.prototype, "scrollIntoView");
	});

	it("uses the single visible button to pay by card and complete checkout", async () => {
		const user = setupUser();
		const {store, payfirmaSale, onThankYouPage} = setup();

		expect(await findCardForm()).toBeInTheDocument();
		expect(screen.getAllByRole("button", {name: /pay|complete/i})).toEqual([payButton()]);

		await user.click(payButton());

		// Completion re-reads the saved order, so paid_at proves the approval was recorded first.
		await waitFor(() => {
			expect(onThankYouPage).toHaveBeenCalledWith(completedOrder({paid_at: PAID_AT, tip: "0.00"}));
		});
		await expectCompletionAttempts(onThankYouPage, 1);
		expect(payfirmaSale).toHaveBeenCalledTimes(1);
		expect(store.getState().app.order?.paid_at).toBe(PAID_AT);
	});

	it("uses the latest persisted tipped total when completing checkout after card approval", async () => {
		const user = setupUser();

		const {onThankYouPage} = setup({
			order: makeOrder({
				custom_attrs: freshDeliveryQuote(),
				services: [deliveryService()],
				delivery_time: "10am - 11am",
			}),
		});

		await findCardForm();

		await user.clear(screen.getByRole("spinbutton", {name: "Tip"}));
		await user.paste("5");
		await user.click(payButton());

		await waitFor(() => {
			expect(onThankYouPage).toHaveBeenCalledWith(completedOrder({
				paid_at: PAID_AT,
				tip: "5",
				total_price: "105.00",
				delivery_time: "10am - 11am",
			}));
		});
		await expectCompletionAttempts(onThankYouPage, 1);
		expect(onThankYouPage.mock.lastCall?.[0].total.price).toBe("105.00");
	});

	it("does not revalidate delivery_time from the latest persisted order before submitting PayHQ payment", async () => {
		const user = setupUser();
		const {payfirmaSale, onThankYouPage} = setup({order: makeOrder({services: [pickupService()]})});
		await findCardForm();

		// Simulate persisted checkout data changing from pickup to Delivery after render.
		saveOrder(makeOrder({
			delivery_time: "",
			custom_attrs: freshDeliveryQuote(),
			services: [deliveryService()],
		}));

		await user.click(payButton());

		await waitFor(() => {
			expect(onThankYouPage).toHaveBeenCalledWith(completedOrder({paid_at: PAID_AT, delivery_time: ""}));
		});
		await expectCompletionAttempts(onThankYouPage, 1);
		expect(payfirmaSale).toHaveBeenCalledTimes(1);
		expect(screen.queryByText("Delivery time is required")).not.toBeInTheDocument();
	});

	it("blocks payment for a restored Delivery address without a quote before contacting PayHQ", async () => {
		const user = setupUser();

		const {payfirmaSale, onThankYouPage, expectRedirectedTo} = setup({
			order: makeOrder({services: [deliveryService()]}),
		});

		await findCardForm();

		await user.click(payButton());

		await expectRedirectedTo(TCheckoutStep.shippingAddress);
		expect(payfirmaSale).not.toHaveBeenCalled();
		expect(onThankYouPage).not.toHaveBeenCalled();
	});

	it("does not recharge when the latest persisted credit-card order is already paid", async () => {
		const user = setupUser();
		const earlierPaidAt = "2026-05-23T11:30:00.000Z";
		const {payfirmaSale, onThankYouPage} = setup({order: makeOrder({paid_at: null})});
		await findCardForm();

		// Simulate another completion path recording payment after render but before click.
		saveOrder(makeOrder({paid_at: earlierPaidAt}));

		await user.click(payButton());

		await waitFor(() => {
			expect(onThankYouPage).toHaveBeenCalledWith(completedOrder({paid_at: earlierPaidAt}));
		});
		await expectCompletionAttempts(onThankYouPage, 1);
		expect(payfirmaSale).not.toHaveBeenCalled();
	});

	it("blocks credit-card payment when the latest persisted customer is incomplete", async () => {
		const user = setupUser();
		const {payfirmaSale, onThankYouPage, expectRedirectedTo} = setup();
		await findCardForm();

		// Simulate persisted checkout data becoming stale after render but before payment submission.
		saveOrder(makeOrder({customer: makeCustomer({phone: ""})}));

		await user.click(payButton());

		await expectRedirectedTo(TCheckoutStep.contactInfo);
		expect(payfirmaSale).not.toHaveBeenCalled();
		expect(onThankYouPage).not.toHaveBeenCalled();
	});

	it("blocks credit-card payment when latest persisted contact is complete but shipping is incomplete", async () => {
		const user = setupUser();
		const {payfirmaSale, onThankYouPage, expectRedirectedTo} = setup();
		await findCardForm();

		// Simulate persisted checkout data changing after render; the submit guard must read this order.
		saveOrder(makeOrder({
			customer: makeCustomer({addresses: []}),
			services: [deliveryService()],
		}));

		await user.click(payButton());

		await expectRedirectedTo(TCheckoutStep.shippingAddress);
		expect(payfirmaSale).not.toHaveBeenCalled();
		expect(onThankYouPage).not.toHaveBeenCalled();
	});

	it("retries only checkout completion after card approval when checkout completion fails", async () => {
		const user = setupUser();
		vi.spyOn(console, "error").mockImplementation(() => {});

		const {payfirmaSale, onThankYouPage} = setup({
			onThankYouPage: vi.fn<TOnThankYouPage>(async () => {})
				.mockRejectedValueOnce(new Error("temporary checkout failure")),
		});

		await findCardForm();

		await user.click(payButton());

		expect(await screen.findByText(COMPLETION_FAILED)).toBeInTheDocument();
		await expectCompletionAttempts(onThankYouPage, 1);
		expect(payfirmaSale).toHaveBeenCalledTimes(1);

		await user.click(completeButton());

		await waitFor(() => expect(onThankYouPage).toHaveResolved());
		expect(onThankYouPage).toHaveBeenLastCalledWith(completedOrder({paid_at: PAID_AT}));
		await expectCompletionAttempts(onThankYouPage, 2);
		expect(payfirmaSale).toHaveBeenCalledTimes(1);
	});

	it("blocks card-approved checkout completion retry when latest persisted prerequisites are incomplete", async () => {
		const user = setupUser();
		vi.spyOn(console, "error").mockImplementation(() => {});

		const {payfirmaSale, onThankYouPage, expectRedirectedTo} = setup({
			onThankYouPage: vi.fn<TOnThankYouPage>(async () => {})
				.mockRejectedValueOnce(new Error("temporary checkout failure")),
		});

		await findCardForm();

		await user.click(payButton());
		expect(await screen.findByText(COMPLETION_FAILED)).toBeInTheDocument();
		await expectCompletionAttempts(onThankYouPage, 1);

		onThankYouPage.mockClear();
		saveOrder(makeOrder({paid_at: PAID_AT, customer: makeCustomer({phone: ""})}));

		await user.click(completeButton());

		await expectRedirectedTo(TCheckoutStep.contactInfo);
		expect(payfirmaSale).toHaveBeenCalledTimes(1);
		expect(onThankYouPage).not.toHaveBeenCalled();
	});

	it("keeps non-credit-card methods on the normal Formik submit path", async () => {
		const user = setupUser();

		const {payfirmaSale, onThankYouPage} = setup({
			order: makeOrder({payment_method_id: PAY_IN_STORE_PAYMENT_METHOD}),
			paymentMethods: [payInStoreMethod, creditCardMethod],
		});

		expect(screen.queryByRole("heading", {name: "Payment details"})).not.toBeInTheDocument();

		await user.click(completeButton());

		await waitFor(() => {
			expect(onThankYouPage).toHaveBeenCalledWith(completedOrder({paid_at: null}));
		});
		await expectCompletionAttempts(onThankYouPage, 1);
		expect(payfirmaSale).not.toHaveBeenCalled();
	});

	it("completes checkout from the latest persisted order when render-time Redux order is stale", async () => {
		const user = setupUser();

		const {store, payfirmaSale, onThankYouPage} = setup({
			order: null,
			paymentMethods: [payInStoreMethod, creditCardMethod],
		});

		// Simulate checkout data being restored after render but before submit.
		saveOrder(makeOrder({id: "restored-order", payment_method_id: PAY_IN_STORE_PAYMENT_METHOD}));

		await user.click(completeButton());

		await waitFor(() => {
			expect(onThankYouPage).toHaveBeenCalledWith(completedOrder({id: "restored-order"}));
		});
		await expectCompletionAttempts(onThankYouPage, 1);
		expect(payfirmaSale).not.toHaveBeenCalled();
		expect(store.getState().app.stepper?.currentStep).toBe(TCheckoutStep.paymentMethod);
	});

	it("shows the decline reason when the card is declined", async () => {
		const user = setupUser();
		vi.spyOn(console, "error").mockImplementation(() => {});

		const {payfirmaSale, onThankYouPage} = setup({
			payfirmaSale: vi.fn<CheckoutApiHandler>(() => Response.json({message: "Card declined"}, {status: 402})),
		});

		await findCardForm();

		await user.click(payButton());

		expect(await screen.findByRole("alert")).toHaveTextContent("Card declined");
		expect(payfirmaSale).toHaveBeenCalledTimes(1);
		expect(onThankYouPage).not.toHaveBeenCalled();
	});

	it("tells the shopper to contact support when an approved payment cannot be recorded", async () => {
		const user = setupUser();
		vi.spyOn(console, "error").mockImplementation(() => {});

		const {payfirmaSale, onThankYouPage} = setup({
			payfirmaSale: vi.fn<CheckoutApiHandler>((requestBody) => {
				localStorage.clear();

				return approveSale(requestBody);
			}),
		});

		await findCardForm();

		await user.click(payButton());

		expect(await screen.findByRole("alert")).toHaveTextContent(
			"Your payment was approved but we could not update your order. Please contact support.",
		);
		expect(payfirmaSale).toHaveBeenCalledTimes(1);
		expect(onThankYouPage).not.toHaveBeenCalled();
		expect(payButton()).toBeEnabled();
		expect(screen.queryByLabelText("Loading…")).not.toBeInTheDocument();
	});

	it("scrolls to the first errored field when credit-card payment validation fails", async () => {
		const user = setupUser();
		const scrollIntoView = vi.spyOn(Element.prototype, "scrollIntoView");

		const {payfirmaSale} = setup({
			order: makeOrder({delivery_time: "10am - 11am", services: [deliveryService()]}),
		});

		await findCardForm();

		const tipInput = screen.getByRole("spinbutton", {name: "Tip"});
		await user.clear(tipInput);
		await user.paste("-5");

		await user.click(payButton());

		expect(await screen.findByText("Tip must be positive")).toBeInTheDocument();
		expect(scrollIntoView.mock.contexts[0]).toBe(tipInput);
		expect(payfirmaSale).not.toHaveBeenCalled();
	});

	it("handles PaymentOutcomeError with a specific support error message", async () => {
		const user = setupUser();
		vi.spyOn(console, "error").mockImplementation(() => {});
		const {onThankYouPage} = setup({order: makeOrder({paid_at: PAID_AT})});
		await findCardForm();

		saveOrder(makeOrder({paid_at: PAID_AT, tip: "5"}));

		await user.click(completeButton());

		// A paid order also shows PayHQ's own approval alert, so this looks for the message itself.
		expect(await screen.findByText(
			"Order data error: Submitted tip does not match the tip already recorded on this order. Please contact support.",
		)).toBeInTheDocument();
		expect(screen.queryByText(/Please try again/)).not.toBeInTheDocument();
		expect(onThankYouPage).not.toHaveBeenCalled();
	});
});
