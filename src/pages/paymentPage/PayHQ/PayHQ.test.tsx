import {vi, type MockInstance} from "vitest";
import React from "react";
import {render, screen, waitFor, act} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {Provider} from "react-redux";
import {configureStore} from "@reduxjs/toolkit";
import appReducer, {setOrder} from "../../../redux/reducers/app";
import {CheckoutConfigProvider} from "../../../contexts/CheckoutConfigContext";
import {
	TPublishingStatus,
	type ICheckoutData,
	type IOrderWithCustmAttr,
	type ITotal,
} from "../../../types/Order";
import {TAddressType} from "../../../types/shippingForm";
import type {CovaCartItem} from "../../../types/cart";
import PayHQ, {type CreatePaymentInstance, type PayHQHandle} from "./PayHQ";

const order = {
	id: "order-1",
	status_id: null,
	payment_method_id: null,
	paid_at: null,
	service_total_price: "0.00",
	payment_mark_up: null,
	total_price: "100.00",
	discount_for_order: null,
	tax_amount: "0.00",
	publishing_status: TPublishingStatus.published,
	created_at: "2026-05-23T00:00:00.000Z",
	tax_calculations: null,
	custom_attrs: {},
	customer: {
		id: "customer-1",
		first_name: "Original",
		last_name: "Customer",
		email: "original@example.com",
		phone: null,
		created_at: "2026-05-23T00:00:00.000Z",
		custom_attrs: null,
		addresses: [
			{
				id: "address-1",
				type: TAddressType.billing,
				is_default: true,
				first_name: "Original",
				last_name: "Customer",
				company: null,
				address_line_1: "123 Main St",
				address_line_2: "Unit 4",
				city: "Vancouver",
				state: "British Columbia",
				country_id: 0,
				zip: "V5K 0A1",
				created_at: "2026-05-23T00:00:00.000Z",
				vwCountry: {
					country_id: 0,
					code: "CA",
					title: "Canada",
				},
			},
		],
	},
} satisfies IOrderWithCustmAttr;

const total = {
	price: "100.00",
	itemsSubTotal: {price: "90.00", qty: 1},
	discount: "0",
	tax: {totalTaxAmount: "10.00", itemsWithTax: [], shipping: {}},
	servicesSubTotal: {price: "0.00", qty: 0},
} satisfies ITotal;

const items = [
	{
		product: {
			ProductId: "item-1",
			Slug: "test-item",
			ClassificationId: 1,
			ClassificationName: "Test classification",
			Name: "Test item",
			ShortDescription: "Short description",
			LongDescription: "Long description",
			HeroShotUri: "https://example.com/item-1.png",
			ProductSpecifications: [],
			Assets: [],
			Availability: [],
			Prices: [],
			UpdatedDateUtc: "2026-05-23T00:00:00.000Z",
		},
		qty: 1,
		total: "90.00",
	},
] satisfies CovaCartItem[];

function jsonResponse(body: Record<string, string | boolean>, status = 200) {
	return new Response(JSON.stringify(body), {status});
}

function renderPayHQ(ui: React.ReactElement) {
	const store = configureStore({
		reducer: {app: appReducer},
		preloadedState: {
			app: {
				show: true,
				isInited: true,
				totalsPending: false,
				globalError: null,
				stepWarning: null,
				order,
				items,
				total,
			},
		},
	});

	return {
		store,
		...render(
			<Provider store={store}>
				<CheckoutConfigProvider
					config={{
						onHide: vi.fn(),
						onThankYouPage: vi.fn(),
						payfirmaInfo: {
							token: "payfirma-api-key",
							environment: "TEST",
							endpoint: "",
						},
					}}
				>
					{ui}
				</CheckoutConfigProvider>
			</Provider>,
		),
	};
}

function submitThroughRef(payHQRef: React.RefObject<PayHQHandle | null>) {
	if (!payHQRef.current) throw new Error("PayHQ is not mounted");

	return payHQRef.current.submitPayment();
}

function PayHQSubmitHarness({
	onPaymentFailed = vi.fn(),
	createPaymentInstance,
	payHQRef,
	tip,
}: {
	onPaymentFailed?: (message: string) => void;
	createPaymentInstance: CreatePaymentInstance;
	payHQRef?: React.RefObject<PayHQHandle | null>;
	tip?: string;
}) {
	const internalRef = React.useRef<PayHQHandle | null>(null);
	const ref = payHQRef ?? internalRef;
	const [result, setResult] = React.useState<string>("");

	return (
		<>
			<PayHQ
				ref={ref}
				tip={tip}
				onPaymentFailed={onPaymentFailed}
				createPaymentInstance={createPaymentInstance}
			/>
			<button
				type="button"
				onClick={async () => {
					try {
						const paymentResult = await ref.current?.submitPayment();

						if (paymentResult?.paidAt) {
							setResult(paymentResult.paidAt);
						}
					} catch {
						// ignore
					}
				}}
			>
				External payment submit
			</button>
			{result && <div data-testid="payment-result">{result}</div>}
		</>
	);
}

describe("PayHQ", () => {
	let fetchSpy: MockInstance<WindowOrWorkerGlobalScope["fetch"]>;

	beforeEach(() => {
		localStorage.clear();
		localStorage.setItem(
			"cc_checkout_data",
			JSON.stringify({order, items, total} satisfies ICheckoutData),
		);
		fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
			jsonResponse({success: true, paidAt: "2026-05-23T12:00:00.000Z"}),
		);
	});

	afterEach(() => {
		vi.restoreAllMocks();
	});

	it("shows required field errors, focuses the first invalid field, and does not request payment when contact details are empty", async () => {
		const user = userEvent.setup();

		const getPaymentToken = vi.fn().mockResolvedValue({
			payment_token: "payment-token-1",
		});

		const createPaymentInstance: CreatePaymentInstance = vi.fn(() => ({
			getPaymentToken,
		}));

		renderPayHQ(
			<PayHQSubmitHarness
				onPaymentFailed={vi.fn()}
				createPaymentInstance={createPaymentInstance}
			/>,
		);

		await waitFor(() => expect(createPaymentInstance).toHaveBeenCalled());
		expect(screen.queryByRole("button", {name: /^pay$/i})).not.toBeInTheDocument();

		const firstNameField = screen.getByLabelText(/first name/i);
		await user.clear(firstNameField);
		await user.clear(screen.getByLabelText(/last name/i));
		await user.type(screen.getByLabelText(/last name/i), "   ");
		await user.clear(screen.getByLabelText(/email/i));
		await user.click(screen.getByRole("button", {name: /external payment submit/i}));

		expect(await screen.findByText("First name is required")).toBeInTheDocument();
		expect(screen.getByText("Last name is required")).toBeInTheDocument();
		expect(screen.getByText("Email is required")).toBeInTheDocument();
		expect(firstNameField).toHaveFocus();
		expect(getPaymentToken).not.toHaveBeenCalled();
		expect(fetchSpy).not.toHaveBeenCalled();
	});

	it("sends the cardholder contact details to the Payfirma sale endpoint", async () => {
		const user = userEvent.setup();

		const getPaymentToken = vi.fn().mockResolvedValue({
			payment_token: "payment-token-1",
		});

		const createPaymentInstance: CreatePaymentInstance = vi.fn(() => ({
			getPaymentToken,
		}));

		renderPayHQ(
			<PayHQSubmitHarness
				onPaymentFailed={vi.fn()}
				createPaymentInstance={createPaymentInstance}
			/>,
		);

		await waitFor(() => expect(createPaymentInstance).toHaveBeenCalled());
		expect(screen.queryByRole("button", {name: /^pay$/i})).not.toBeInTheDocument();

		await user.clear(screen.getByLabelText(/first name/i));
		await user.paste(" Ada ");
		const emailField = screen.getByLabelText(/email/i);
		expect(emailField).toHaveValue("original@example.com");

		await user.clear(screen.getByLabelText(/last name/i));
		await user.paste(" Lovelace ");
		await user.clear(emailField);
		await user.paste(" ada@example.com ");
		await user.clear(screen.getByLabelText(/address 1/i));
		await user.paste(" 456 Oak Ave ");
		await user.clear(screen.getByLabelText(/address 2/i));
		await user.paste(" Suite 12 ");
		await user.clear(screen.getByLabelText(/city/i));
		await user.paste(" Victoria ");
		await user.clear(screen.getByLabelText(/postal code/i));
		await user.paste(" V8W 1A1 ");
		await user.click(screen.getByRole("button", {name: /external payment submit/i}));

		await waitFor(() => expect(fetchSpy).toHaveBeenCalledWith(
			"/api/payfirmaSale",
			expect.any(Object),
		));

		const [, requestInit] = fetchSpy.mock.calls[0];
		const body: unknown = JSON.parse(String(requestInit?.body));

		expect(body).toEqual(
			expect.objectContaining({
				orderId: "order-1",
				firstName: "Ada",
				lastName: "Lovelace",
				email: "ada@example.com",
				address1: "456 Oak Ave",
				address2: "Suite 12",
				city: "Victoria",
				country: "CA",
				postalCode: "V8W 1A1",
				province: "BC",
				paymentToken: "payment-token-1",
				items,
				total,
				order: expect.objectContaining({id: "order-1"}),
			}),
		);

		expect(await screen.findByTestId("payment-result")).toHaveTextContent(
			"2026-05-23T12:00:00.000Z",
		);
	});

	it("refreshes billing fields and sale payload when the checkout order changes", async () => {
		const user = userEvent.setup();

		const getPaymentToken = vi.fn().mockResolvedValue({
			payment_token: "payment-token-2",
		});

		const createPaymentInstance: CreatePaymentInstance = vi.fn(() => ({
			getPaymentToken,
		}));

		const {store} = renderPayHQ(
			<PayHQSubmitHarness createPaymentInstance={createPaymentInstance} />,
		);

		await waitFor(() => expect(createPaymentInstance).toHaveBeenCalled());

		const updatedOrder = {
			...order,
			id: "order-2",
			customer: {
				...order.customer,
				first_name: "Updated",
				last_name: "Buyer",
				email: "updated@example.com",
				addresses: [
					{
						...order.customer.addresses[0],
						address_line_1: "999 Fresh St",
						address_line_2: "Suite 9",
						city: "Kelowna",
						state: "British Columbia",
						zip: "V1Y 1A1",
					},
				],
			},
		} satisfies IOrderWithCustmAttr;

		localStorage.setItem(
			"cc_checkout_data",
			JSON.stringify({order: updatedOrder, items, total} satisfies ICheckoutData),
		);

		act(() => {
			store.dispatch(setOrder(updatedOrder));
		});

		await waitFor(() =>
			expect(screen.getByRole("textbox", {name: /first name/i})).toHaveValue(
				"Updated",
			),
		);
		expect(screen.getByRole("textbox", {name: /last name/i})).toHaveValue(
			"Buyer",
		);
		expect(screen.getByRole("textbox", {name: /email/i})).toHaveValue(
			"updated@example.com",
		);
		expect(screen.getByRole("textbox", {name: /address 1/i})).toHaveValue(
			"999 Fresh St",
		);
		expect(screen.getByRole("textbox", {name: /address 2/i})).toHaveValue(
			"Suite 9",
		);
		expect(screen.getByRole("textbox", {name: /city/i})).toHaveValue(
			"Kelowna",
		);
		expect(screen.getByRole("textbox", {name: /postal code/i})).toHaveValue(
			"V1Y 1A1",
		);
		expect(screen.getByRole("combobox", {name: /select country/i})).toHaveValue(
			"CA",
		);
		expect(
			screen.getByRole("combobox", {name: /province\/state/i}),
		).toHaveValue("British Columbia");

		await user.click(screen.getByRole("button", {name: /external payment submit/i}));

		await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(1));
		const [requestUrl, requestInit] = fetchSpy.mock.calls[0];
		expect(requestUrl).toBe("/api/payfirmaSale");
		expect(requestInit?.method).toBe("POST");
		const requestBody: unknown = JSON.parse(String(requestInit?.body));

		expect(requestBody).toEqual(
			expect.objectContaining({
				orderId: "order-2",
				firstName: "Updated",
				lastName: "Buyer",
				email: "updated@example.com",
				address1: "999 Fresh St",
				address2: "Suite 9",
				city: "Kelowna",
				country: "CA",
				postalCode: "V1Y 1A1",
				province: "BC",
				order: expect.objectContaining({
					id: "order-2",
					customer: expect.objectContaining({
						first_name: "Updated",
						last_name: "Buyer",
						email: "updated@example.com",
						addresses: [
							expect.objectContaining({
								address_line_1: "999 Fresh St",
								address_line_2: "Suite 9",
								city: "Kelowna",
								state: "British Columbia",
								zip: "V1Y 1A1",
								vwCountry: expect.objectContaining({code: "CA", title: "Canada"}),
							}),
						],
					}),
				}),
			}),
		);
	});

	it("prevents duplicate sale attempts if submitPayment is called again while in flight", async () => {
		const tokenRequest = Promise.withResolvers<{payment_token: string}>();

		const getPaymentToken = vi.fn().mockReturnValue(tokenRequest.promise);

		const createPaymentInstance: CreatePaymentInstance = vi.fn(() => ({
			getPaymentToken,
		}));

		const payHQRef = React.createRef<PayHQHandle>();

		renderPayHQ(
			<PayHQSubmitHarness
				payHQRef={payHQRef}
				onPaymentFailed={vi.fn()}
				createPaymentInstance={createPaymentInstance}
			/>,
		);

		await waitFor(() => expect(createPaymentInstance).toHaveBeenCalled());

		// Trigger two submissions synchronously
		let submit1: ReturnType<PayHQHandle["submitPayment"]> | undefined;
		let submit2: ReturnType<PayHQHandle["submitPayment"]> | undefined;
		act(() => {
			submit1 = submitThroughRef(payHQRef);
			submit2 = submitThroughRef(payHQRef);
		});

		// Second should reject immediately because first is in flight
		await expect(submit2).rejects.toThrow("Payment is already being processed.");

		// Resolve first
		await act(async () => {
			tokenRequest.resolve({payment_token: "payment-token-1"});
			await submit1;
		});

		expect(getPaymentToken).toHaveBeenCalledTimes(1);
		expect(fetchSpy).toHaveBeenCalledTimes(1);
	});

	it("prevents duplicate sale attempts if submitPayment is called again after success", async () => {
		const getPaymentToken = vi.fn().mockResolvedValue({
			payment_token: "payment-token-1",
		});

		const createPaymentInstance: CreatePaymentInstance = vi.fn(() => ({
			getPaymentToken,
		}));

		const payHQRef = React.createRef<PayHQHandle>();

		renderPayHQ(
			<PayHQSubmitHarness
				payHQRef={payHQRef}
				onPaymentFailed={vi.fn()}
				createPaymentInstance={createPaymentInstance}
			/>,
		);

		await waitFor(() => expect(createPaymentInstance).toHaveBeenCalled());

		// First submission succeeds
		await act(async () => {
			await submitThroughRef(payHQRef);
		});
		expect(fetchSpy).toHaveBeenCalledTimes(1);

		// Second submission should fail because already approved
		let submit2: ReturnType<PayHQHandle["submitPayment"]> | undefined;
		act(() => {
			submit2 = submitThroughRef(payHQRef);
		});
		await expect(submit2).rejects.toThrow("Payment has already been approved.");

		// Fetch and getPaymentToken shouldn't be called again
		expect(getPaymentToken).toHaveBeenCalledTimes(1);
		expect(fetchSpy).toHaveBeenCalledTimes(1);
	});

	it("rejects and reports failure if the sale fails", async () => {
		const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});

		const getPaymentToken = vi.fn().mockResolvedValue({
			payment_token: "payment-token-1",
		});

		const createPaymentInstance: CreatePaymentInstance = vi.fn(() => ({
			getPaymentToken,
		}));

		fetchSpy.mockResolvedValue(
			jsonResponse({message: "Card declined by issuer"}, 402),
		);

		const onPaymentFailed = vi.fn();
		const payHQRef = React.createRef<PayHQHandle>();

		try {
			renderPayHQ(
				<PayHQSubmitHarness
					payHQRef={payHQRef}
					onPaymentFailed={onPaymentFailed}
					createPaymentInstance={createPaymentInstance}
				/>,
			);

			await waitFor(() => expect(createPaymentInstance).toHaveBeenCalled());

			await act(async () => {
				const submitResult = submitThroughRef(payHQRef);
				await expect(submitResult).rejects.toThrow("Card declined by issuer");
			});
			expect(consoleSpy).toHaveBeenCalledWith(
				"[PayHQ] Payment failed",
				"Card declined by issuer",
			);
			expect(onPaymentFailed).toHaveBeenCalledWith("Card declined by issuer");
		} finally {
			consoleSpy.mockRestore();
		}
	});

	it("does not tokenize or submit a sale when persisted checkout session data is missing", async () => {
		const getPaymentToken = vi.fn().mockResolvedValue({
			payment_token: "payment-token-1",
		});

		const createPaymentInstance: CreatePaymentInstance = vi.fn(() => ({
			getPaymentToken,
		}));

		const onPaymentFailed = vi.fn();
		const payHQRef = React.createRef<PayHQHandle>();

		localStorage.removeItem("cc_checkout_data");

		renderPayHQ(
			<PayHQSubmitHarness
				payHQRef={payHQRef}
				onPaymentFailed={onPaymentFailed}
				createPaymentInstance={createPaymentInstance}
			/>,
		);

		await waitFor(() => expect(createPaymentInstance).toHaveBeenCalled());

		await act(async () => {
			const submitResult = submitThroughRef(payHQRef);
			await expect(submitResult).rejects.toThrow(
				"Unable to start payment because checkout session data is missing. Please refresh and try again.",
			);
		});

		expect(onPaymentFailed).toHaveBeenCalledWith(
			"Unable to start payment because checkout session data is missing. Please refresh and try again.",
		);
		expect(getPaymentToken).not.toHaveBeenCalled();
		expect(fetchSpy).not.toHaveBeenCalled();
	});

	it("applies the tip prop to the payment POST payload", async () => {
		const user = userEvent.setup();

		const getPaymentToken = vi.fn().mockResolvedValue({
			payment_token: "payment-token-1",
		});

		const createPaymentInstance: CreatePaymentInstance = vi.fn(() => ({
			getPaymentToken,
		}));

		renderPayHQ(
			<PayHQSubmitHarness
				tip="5"
				onPaymentFailed={vi.fn()}
				createPaymentInstance={createPaymentInstance}
			/>,
		);

		await waitFor(() => expect(createPaymentInstance).toHaveBeenCalled());
		await user.click(screen.getByRole("button", {name: /external payment submit/i}));

		await waitFor(() => expect(fetchSpy).toHaveBeenCalledWith(
			"/api/payfirmaSale",
			expect.any(Object),
		));

		const [, requestInit] = fetchSpy.mock.calls[0];
		const body: unknown = JSON.parse(String(requestInit?.body));

		expect(body).toEqual(
			expect.objectContaining({
				order: expect.objectContaining({total_price: "105.00"}),
				total: expect.objectContaining({price: "105.00"}),
			}),
		);
	});

	it("rejects when the API response has success: false", async () => {
		const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});

		const getPaymentToken = vi.fn().mockResolvedValue({
			payment_token: "payment-token-1",
		});

		const createPaymentInstance: CreatePaymentInstance = vi.fn(() => ({
			getPaymentToken,
		}));

		fetchSpy.mockResolvedValue(
			jsonResponse({success: false, message: "Declined by bank"}),
		);

		const onPaymentFailed = vi.fn();
		const payHQRef = React.createRef<PayHQHandle>();

		try {
			renderPayHQ(
				<PayHQSubmitHarness
					payHQRef={payHQRef}
					onPaymentFailed={onPaymentFailed}
					createPaymentInstance={createPaymentInstance}
				/>,
			);

			await waitFor(() => expect(createPaymentInstance).toHaveBeenCalled());

			await act(async () => {
				const submitResult = submitThroughRef(payHQRef);
				await expect(submitResult).rejects.toThrow("Declined by bank");
			});

			expect(consoleSpy).toHaveBeenCalledWith(
				"[PayHQ] Payment failed",
				"Declined by bank",
			);
			expect(onPaymentFailed).toHaveBeenCalledWith("Declined by bank");
		} finally {
			consoleSpy.mockRestore();
		}
	});

	it("warns and uses a client timestamp when a successful sale omits paidAt", async () => {
		vi.useFakeTimers({toFake: ["Date"]}).setSystemTime(new Date("2026-05-30T10:00:00.000Z"));
		const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

		const getPaymentToken = vi.fn().mockResolvedValue({
			payment_token: "payment-token-1",
		});

		const createPaymentInstance: CreatePaymentInstance = vi.fn(() => ({
			getPaymentToken,
		}));

		const payHQRef = React.createRef<PayHQHandle>();

		fetchSpy.mockResolvedValue(jsonResponse({success: true}));

		try {
			renderPayHQ(
				<PayHQSubmitHarness
					payHQRef={payHQRef}
					onPaymentFailed={vi.fn()}
					createPaymentInstance={createPaymentInstance}
				/>,
			);

			await waitFor(() => expect(createPaymentInstance).toHaveBeenCalled());

			let result: {paidAt: string} | undefined;
			await act(async () => {
				result = await submitThroughRef(payHQRef);
			});

			expect(result?.paidAt).toBe("2026-05-30T10:00:00.000Z");
			expect(warnSpy).toHaveBeenCalledWith(
				"[PayHQ] /api/payfirmaSale returned success without a valid paidAt; using client timestamp as fallback.",
			);
		} finally {
			warnSpy.mockRestore();
			vi.useRealTimers();
		}
	});
});
