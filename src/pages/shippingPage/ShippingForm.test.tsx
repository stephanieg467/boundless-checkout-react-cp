import {fireEvent, screen, waitFor, within} from "@testing-library/react";
import {vi} from "vitest";
import {
	cartItemWith,
	completeCustomer,
	completeShippingAddress,
	deliveryService,
	orderWith,
	pickupService,
	shippingService,
	stepperWith,
	totalWith,
} from "../../__tests__/checkoutPageTestUtils";
import {
	renderCheckout,
	stubCheckoutApi,
	type CheckoutApiHandler,
} from "../../__tests__/checkoutTestHarness";
import {
	CREDIT_CARD_PAYMENT_METHOD,
	DELIVERY_ID,
	DELIVERY_INFO,
	SELF_PICKUP_ID,
	SELF_PICKUP_INFO,
	SHIPPING_COST,
	SHIPPING_DELIVERY_INFO,
} from "../../constants";
import {getCheckoutData, setLocalStorageCheckoutData} from "../../hooks/checkoutData";
import type {DeliveryQuoteResponse} from "../../lib/deliveryQuote";
import type {DeliveryTimeSlot} from "../../lib/deliveryTimes";
import type {CovaCartItem} from "../../types/cart";
import {TCheckoutStep} from "../../types/common";
import type {IOrderWithCustmAttr, ITotal} from "../../types/Order";
import {TAddressType, type ICheckoutShippingPageData} from "../../types/shippingForm";
import ShippingForm from "./ShippingForm";

const PAID_SLOT = "10am - 11am";

const FREE_SLOT = "12pm - 1pm";

const PICKUP_OPTION = /^In Store Pick Up/;

const DELIVERY_OPTION = /^Deliver order to your address/;

const wednesdayDeliveryTimes: DeliveryTimeSlot[] = [
	{days: ["Wednesday"], timeStart: "10:00", timeEnd: "11:00", applyDeliveryFee: true},
	{days: ["Wednesday"], timeStart: "12:00", timeEnd: "13:00", applyDeliveryFee: false},
];

const asapDeliveryTimes = (applyDeliveryFee: boolean): DeliveryTimeSlot[] => [
	{
		days: ["Wednesday"],
		timeStart: "10:00",
		timeEnd: "11:00",
		applyDeliveryFee,
		asapDeliveryAvailable: true,
	},
];

const regularItem = cartItemWith();

const dropShipItem = cartItemWith({
	product: {
		ProductSpecifications: [{DisplayName: "Is Drop Shipping Inventory", Unit: "", Value: "Yes"}],
	},
});

const shippingPage: ICheckoutShippingPageData = {
	shippingAddress: null,
	billingAddress: completeShippingAddress({
		type: TAddressType.billing,
		first_name: "Initial",
		last_name: "Billing",
		address_line_1: "1 Billing St",
	}),
	options: {delivery: [SELF_PICKUP_INFO, DELIVERY_INFO, SHIPPING_DELIVERY_INFO]},
};

const quoteReply = (quote: DeliveryQuoteResponse) => () => Response.json(quote);

const localQuote: DeliveryQuoteResponse = {status: "ok", fee: "6.00", zoneLabel: "Naramata", distanceKm: 20};

const outOfRangeQuote: DeliveryQuoteResponse = {status: "out_of_range", maxKm: 30};

const setup = ({
	order: orderOverrides,
	items = [regularItem],
	total = totalWith(),
	deliveryTimes = wednesdayDeliveryTimes,
	deliveryQuote = vi.fn<CheckoutApiHandler>(quoteReply(localQuote)),
}: {
	order: Partial<IOrderWithCustmAttr>;
	items?: CovaCartItem[];
	total?: ITotal;
	deliveryTimes?: DeliveryTimeSlot[];
	deliveryQuote?: ReturnType<typeof vi.fn<CheckoutApiHandler>>;
}) => {
	const order = orderWith({
		customer: completeCustomer({first_name: "Stale", last_name: "Customer"}),
		tax_amount: "0",
		total_price: "10.00",
		service_total_price: "0.00",
		servicesSubTotal: {qty: 0, price: "0.00"},
		...orderOverrides,
	});

	const stepper = stepperWith({
		currentStep: TCheckoutStep.shippingAddress,
		filledSteps: [TCheckoutStep.contactInfo],
	});

	stubCheckoutApi({
		"/api/deliveryQuote": deliveryQuote,
		"/api/deliveryTimes": () => Response.json(deliveryTimes),
	});
	setLocalStorageCheckoutData({order, total});
	const savedBefore = getCheckoutData();

	const {store} = renderCheckout(<ShippingForm shippingPage={shippingPage} />, {
		app: {order, total, items, stepper},
	});

	const expectQuotedAddresses = (expected: unknown[]) => {
		const quotedAddresses: unknown[] = deliveryQuote.mock.calls.map(([requestBody]) => JSON.parse(requestBody));
		expect(quotedAddresses).toEqual(expected);
	};

	const expectNothingSaved = () => {
		expect(getCheckoutData()).toEqual(savedBefore);
		expect(store.getState().app.order).toEqual(order);
		expect(store.getState().app.total).toEqual(total);
		expect(store.getState().app.stepper).toEqual(stepper);
	};

	const continueToPayment = async () => {
		fireEvent.click(continueButton());
		await waitFor(() => {
			expect(store.getState().app.stepper?.currentStep).toBe(TCheckoutStep.paymentMethod);
		});

		return savedCheckout();
	};

	return {store, deliveryQuote, expectQuotedAddresses, expectNothingSaved, continueToPayment};
};

const savedCheckout = () => {
	const {order, total} = getCheckoutData() ?? {};

	if (!order || !total) throw new Error("Expected a saved order and total");

	return {order, total};
};

const continueButton = () => screen.getByRole("button", {name: "Continue to payment"});

const deliveryTimeSelector = () => screen.getByRole("combobox", {name: "Delivery time"});

// Every quote message offers exactly one of these actions.
const quoteFeedbackAction = () =>
	screen.queryByRole("button", {name: /^(Switch to Delivery|Switch to Shipping|Use this address)$/});

const addressSection = (heading: "Shipping address" | "Delivery address" | "Billing address") => {
	const section = screen.getByRole("heading", {name: heading}).parentElement;

	if (!section) throw new Error(`Expected a section for ${heading}`);

	return within(section);
};

const fillAddress = (
	section: ReturnType<typeof addressSection>,
	overrides: Partial<Record<"firstName" | "lastName" | "address" | "zip" | "city" | "province", string>> = {},
) => {
	const values = {
		firstName: "Jane",
		lastName: "Customer",
		address: "123 Main St",
		zip: "V2A 1A1",
		city: "Penticton",
		province: "BC",
		...overrides,
	};

	fireEvent.change(section.getByLabelText(/^First name/), {target: {value: values.firstName}});
	fireEvent.change(section.getByLabelText(/^Last name/), {target: {value: values.lastName}});
	fireEvent.change(section.getByLabelText(/^Address/), {target: {value: values.address}});
	fireEvent.change(section.getByLabelText(/^Postal code/), {target: {value: values.zip}});
	fireEvent.change(section.getByLabelText(/^City/), {target: {value: values.city}});
	fireEvent.change(section.getByLabelText(/^Province/), {target: {value: values.province}});
};

const chooseDeliveryTime = async (label: string) => {
	await screen.findByRole("option", {name: new RegExp(`^${label}`)});
	fireEvent.change(deliveryTimeSelector(), {target: {value: label}});
};

const expectSavedShippingFee = (
	{order, total}: ReturnType<typeof savedCheckout>,
	expectedRate: string,
	expectedTax: number,
) => {
	expect(order.service_total_price).toBe(expectedRate);
	expect(order.custom_attrs.shippingRate).toBe(expectedRate);
	expect(order.servicesSubTotal?.price).toBe(expectedRate);
	expect(total.servicesSubTotal.price).toBe(expectedRate);
	expect(order.custom_attrs.shippingTax).toBe(expectedTax);
	expect(total.tax.shipping.shippingTaxes).toBe(expectedTax.toString());
};

describe("ShippingForm checkout address persistence", () => {
	beforeEach(() => {
		// Wednesday, 8am in Vancouver.
		vi.useFakeTimers({toFake: ["Date"], now: new Date("2026-07-08T15:00:00Z")});
	});

	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
		localStorage.clear();
	});

	it("hides an old saved quote from slot prices while editing a Delivery address", async () => {
		const {expectQuotedAddresses} = setup({
			order: {
				services: [deliveryService()],
				custom_attrs: {deliveryQuote: {fee: "6.00", zoneLabel: "Naramata", quotedAt: Date.now()}},
			},
		});

		expect(await screen.findByRole("option", {name: PAID_SLOT})).toBeInTheDocument();
		expect(screen.getByRole("option", {name: `${FREE_SLOT} — Free delivery`})).toBeInTheDocument();
		expect(deliveryTimeSelector()).not.toHaveTextContent("$6.00");

		const address = addressSection("Delivery address");
		fillAddress(address, {city: "Naramata", zip: "V0H 1N0"});
		await waitFor(() => expect(address.getByLabelText(/^City/)).toHaveValue("Naramata"));
		expect(deliveryTimeSelector()).not.toHaveTextContent("$6.00");
		expectQuotedAddresses([]);
	});

	it.each([
		{name: "Pickup", service: pickupService(), items: [regularItem]},
		{name: "Shipping", service: shippingService(), items: [regularItem]},
		{name: "drop-ship-only Delivery", service: deliveryService(), items: [dropShipItem]},
	])(
		"does not show ASAP for $name because the regular delivery-time selector is hidden",
		async ({service, items}) => {
			setup({
				order: {services: [service]},
				items,
				deliveryTimes: asapDeliveryTimes(false),
			});

			await screen.findByText(/Free delivery available on all time slots/);

			expect(screen.queryByRole("combobox", {name: "Delivery time"})).not.toBeInTheDocument();
			expect(screen.queryByRole("option", {name: /^ASAP/})).not.toBeInTheDocument();
		},
	);

	it("requires delivery_time before submitting Delivery with regular items", async () => {
		const {expectNothingSaved} = setup({order: {services: [deliveryService()]}});
		fillAddress(addressSection("Delivery address"));

		// A click would stop at the browser's own required-field check.
		const form = continueButton().closest("form");

		if (!form) throw new Error("Expected continue button to be inside a form");

		fireEvent.submit(form);

		expect(await screen.findByText("Delivery time is required")).toBeInTheDocument();
		expectNothingSaved();
	});

	it("persists order.delivery_time on successful Delivery submit", async () => {
		const {continueToPayment} = setup({order: {services: [deliveryService()]}});
		fillAddress(addressSection("Delivery address"));
		await chooseDeliveryTime(PAID_SLOT);

		const saved = await continueToPayment();

		expect(saved.order.delivery_time).toBe(PAID_SLOT);
		expect(saved.order.delivery_date).toBe("Wednesday, July 8, 2026");
	});

	it("makes the customer accept a later delivery date before choosing and saving a time", async () => {
		const {continueToPayment} = setup({
			order: {services: [pickupService()]},
			deliveryTimes: [{days: ["Friday"], timeStart: "10:00", timeEnd: "11:00"}],
		});

		await screen.findByText(/^Delivery fee is based on/);
		fireEvent.click(screen.getByRole("radio", {name: DELIVERY_OPTION}));

		const dialog = await screen.findByRole("dialog", {name: "Delivery is closed for today"});
		expect(dialog).toHaveAccessibleDescription("Your order will be delivered on Friday, July 10, 2026.");

		fireEvent.keyDown(dialog, {key: "Escape"});
		expect(screen.getByRole("dialog")).toBeVisible();

		fireEvent.click(within(dialog).getByRole("button", {name: "Accept"}));
		await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

		fillAddress(addressSection("Delivery address"));
		await chooseDeliveryTime(PAID_SLOT);

		const saved = await continueToPayment();

		expect(saved.order.delivery_time).toBe(PAID_SLOT);
		expect(saved.order.delivery_date).toBe("Friday, July 10, 2026");
	});

	it("asks again and clears the chosen time when a restored order's delivery date has changed", async () => {
		setup({
			order: {
				services: [deliveryService()],
				delivery_time: PAID_SLOT,
				delivery_date: "Thursday, July 9, 2026",
			},
			deliveryTimes: [{days: ["Friday"], timeStart: "10:00", timeEnd: "11:00"}],
		});

		const dialog = await screen.findByRole("dialog", {name: "Delivery is closed for today"});
		expect(dialog).toHaveAccessibleDescription("Your order will be delivered on Friday, July 10, 2026.");

		fireEvent.click(within(dialog).getByRole("button", {name: "Accept"}));
		await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

		expect(deliveryTimeSelector()).toHaveValue("");
	});

	it("persists the Delivery fee when the selected regular delivery time applies the fee", async () => {
		const {continueToPayment, expectQuotedAddresses} = setup({order: {services: [deliveryService()]}});
		fillAddress(addressSection("Delivery address"));
		await chooseDeliveryTime(PAID_SLOT);

		const saved = await continueToPayment();

		expectSavedShippingFee(saved, "6.00", 0.3);
		expect(saved.order.custom_attrs.originalShippingRate).toBe("6.00");
		expect(saved.order.custom_attrs.deliveryQuote).toEqual({
			fee: "6.00", zoneLabel: "Naramata", quotedAt: Date.now(),
		});
		expect(saved.order.custom_attrs.freeShippingApplied).toBe(false);
		expectQuotedAddresses([
			{street: "123 Main St", unit: "", city: "Penticton", province: "BC", postalCode: "V2A 1A1"},
		]);
	});

	it("persists and prices paid ASAP Delivery like any fee-bearing delivery-time option", async () => {
		const {continueToPayment} = setup({
			order: {services: [deliveryService()]},
			deliveryTimes: asapDeliveryTimes(true),
		});

		fillAddress(addressSection("Delivery address"));
		await chooseDeliveryTime("ASAP");

		const saved = await continueToPayment();

		expect(saved.order.delivery_time).toBe("ASAP");
		expectSavedShippingFee(saved, "6.00", 0.3);
	});

	it("waives the Delivery fee for fee-free ASAP Delivery", async () => {
		const {continueToPayment} = setup({
			order: {services: [deliveryService()]},
			deliveryTimes: asapDeliveryTimes(false),
		});

		fillAddress(addressSection("Delivery address"));
		await chooseDeliveryTime("ASAP");

		const saved = await continueToPayment();

		expect(saved.order.delivery_time).toBe("ASAP");
		expectSavedShippingFee(saved, "0.00", 0);
	});

	it("waives the Delivery fee when the selected regular delivery time is fee-free", async () => {
		const {continueToPayment} = setup({order: {services: [deliveryService()]}});
		fillAddress(addressSection("Delivery address"));
		await chooseDeliveryTime(FREE_SLOT);

		const saved = await continueToPayment();

		expectSavedShippingFee(saved, "0.00", 0);
		expect(saved.order.custom_attrs.freeShippingApplied).toBe(true);
		expect(saved.order.custom_attrs.originalShippingRate).toBe("6.00");
	});

	it("keeps free Shipping above the free-shipping threshold and ignores delivery-time fee metadata", async () => {
		const {continueToPayment} = setup({
			order: {services: [shippingService()], delivery_time: PAID_SLOT},
			total: totalWith({price: "100.00", itemsSubTotal: {price: "100.00", qty: 1}}),
			deliveryQuote: vi.fn<CheckoutApiHandler>(quoteReply(outOfRangeQuote)),
		});

		await screen.findByText(/Free delivery available on select time slots/);
		fillAddress(addressSection("Shipping address"));

		const saved = await continueToPayment();

		expectSavedShippingFee(saved, "0.00", 0);
		expect(saved.order.custom_attrs.originalShippingRate).toBe(SHIPPING_COST);
		expect(saved.order.custom_attrs.freeShippingApplied).toBe(true);
		expect(saved.order.delivery_time).toBeUndefined();
	});

	it("applies the Delivery fee for a mixed cart with no drop-ship delivery time yet until Delivery Details recalculates", async () => {
		const {continueToPayment} = setup({
			order: {services: [deliveryService()]},
			items: [regularItem, dropShipItem],
		});

		fillAddress(addressSection("Delivery address"));
		await chooseDeliveryTime(FREE_SLOT);

		const saved = await continueToPayment();

		expectSavedShippingFee(saved, "6.00", 0.3);
	});

	it("quotes a non-Penticton BC address again on every Delivery submit, never on field edits", async () => {
		const {continueToPayment, deliveryQuote, expectQuotedAddresses} = setup({
			order: {
				services: [deliveryService()],
				custom_attrs: {deliveryQuote: {fee: "4.00", zoneLabel: "Old", quotedAt: Date.now()}},
			},
			items: [dropShipItem],
		});

		const address = addressSection("Delivery address");
		fillAddress(address, {city: "Naramata", zip: "V0H 1N0"});
		expectQuotedAddresses([]);

		await continueToPayment();
		fireEvent.change(address.getByLabelText(/^Address/), {target: {value: "2 New St"}});
		expect(deliveryQuote).toHaveBeenCalledTimes(1);

		fireEvent.click(continueButton());
		await waitFor(() => {
			expect(savedCheckout().order.customer?.addresses[0].address_line_1).toBe("2 New St");
		});
		expectQuotedAddresses([
			expect.objectContaining({street: "123 Main St", city: "Naramata", postalCode: "V0H 1N0"}),
			expect.objectContaining({street: "2 New St", city: "Naramata", postalCode: "V0H 1N0"}),
		]);
	});

	it("rejects a non-BC Delivery postal code before requesting a quote", async () => {
		const {expectNothingSaved, expectQuotedAddresses} = setup({
			order: {services: [deliveryService()]},
			items: [dropShipItem],
		});

		const address = addressSection("Delivery address");
		fillAddress(address, {zip: "T2P 1A1"});
		fireEvent.click(continueButton());
		expect(continueButton()).toBeDisabled();
		await waitFor(() => expect(continueButton()).toBeEnabled());

		expect(address.getByLabelText(/^Postal code/)).toHaveAccessibleDescription(
			"Delivery is only available within British Columbia. Please enter a valid BC postal code.",
		);
		expectQuotedAddresses([]);
		expectNothingSaved();
	});

	it.each([
		{
			quote: outOfRangeQuote,
			message: "Local delivery is available up to 30 km from the store. Please switch to Shipping.",
		},
		{
			quote: {status: "unverifiable"} satisfies DeliveryQuoteResponse,
			message: "We couldn't verify your delivery address.",
		},
	])("blocks $quote.status without saving, advancing, mutating the order or changing the method", async ({quote, message}) => {
		const {expectNothingSaved} = setup({
			order: {
				services: [deliveryService()],
				custom_attrs: {deliveryQuote: {fee: "4.00", zoneLabel: "Old", quotedAt: 1}},
			},
			items: [dropShipItem],
			deliveryQuote: vi.fn<CheckoutApiHandler>(quoteReply(quote)),
		});

		fillAddress(addressSection("Delivery address"));
		fireEvent.click(continueButton());

		expect(await screen.findByRole("alert")).toHaveTextContent(message);
		expect(screen.getByRole("radio", {name: DELIVERY_OPTION})).toBeChecked();
		expectNothingSaved();
		expect(continueButton()).toBeEnabled();
	});

	it("accepts a corrected address into Formik before re-quoting and saves only after ok", async () => {
		const correctedAddress = {street: "385 Martin St", unit: "2", city: "Naramata", province: "BC", postalCode: "V0H 1N0"};

		const {expectNothingSaved, expectQuotedAddresses, store} = setup({
			order: {services: [deliveryService()]},
			deliveryQuote: vi.fn<CheckoutApiHandler>(quoteReply(localQuote))
				.mockImplementationOnce(quoteReply({status: "needs_confirmation", address: correctedAddress})),
		});

		const address = addressSection("Delivery address");
		fillAddress(address);
		await chooseDeliveryTime(PAID_SLOT);
		fireEvent.click(continueButton());

		expect(await screen.findByText("385 Martin St, 2, Naramata, BC, V0H 1N0")).toBeInTheDocument();
		expectNothingSaved();
		fireEvent.click(screen.getByRole("button", {name: "Use this address"}));

		await waitFor(() => {
			expect(store.getState().app.stepper?.currentStep).toBe(TCheckoutStep.paymentMethod);
		});
		expectQuotedAddresses([
			expect.objectContaining({street: "123 Main St"}),
			correctedAddress,
		]);
		expect(address.getByLabelText(/^Address/)).toHaveValue(correctedAddress.street);
		expect(address.getByLabelText(/^Apartment/)).toHaveValue(correctedAddress.unit);
		expect(address.getByLabelText(/^City/)).toHaveValue(correctedAddress.city);
		expect(address.getByLabelText(/^Province/)).toHaveValue(correctedAddress.province);
		expect(address.getByLabelText(/^Postal code/)).toHaveValue(correctedAddress.postalCode);
		const {order} = savedCheckout();
		expect(order.customer?.addresses[0]).toEqual(expect.objectContaining({
			first_name: "Jane", address_line_1: correctedAddress.street, address_line_2: "2", city: correctedAddress.city, zip: correctedAddress.postalCode,
		}));
		expect(order.delivery_time).toBe(PAID_SLOT);
		expect(quoteFeedbackAction()).not.toBeInTheDocument();
	});

	it("clears quote feedback when the address is edited without making another quote request", async () => {
		const {expectNothingSaved, deliveryQuote} = setup({
			order: {services: [deliveryService()]},
			deliveryQuote: vi.fn<CheckoutApiHandler>(quoteReply({status: "unverifiable"})),
		});

		const address = addressSection("Delivery address");
		fillAddress(address, {province: "British Columbia"});
		await chooseDeliveryTime(PAID_SLOT);
		fireEvent.click(continueButton());
		await screen.findByText(/^We couldn't verify your delivery address/);

		fireEvent.change(address.getByLabelText(/^Address/), {target: {value: "2 Edited St"}});
		await waitFor(() => expect(quoteFeedbackAction()).not.toBeInTheDocument());
		expect(deliveryQuote).toHaveBeenCalledTimes(1);
		expectNothingSaved();
	});

	it("drops a stale quote on Pickup submit without requesting another", async () => {
		const {continueToPayment, expectQuotedAddresses} = setup({
			order: {
				services: [pickupService()],
				custom_attrs: {deliveryQuote: {fee: "6.00", zoneLabel: "Old", quotedAt: 1}},
			},
		});

		const saved = await continueToPayment();

		expect(saved.order.custom_attrs).not.toHaveProperty("deliveryQuote");
		expectQuotedAddresses([]);
	});

	it("allows Shipping to an address outside the delivery range without storing a quote", async () => {
		const {continueToPayment} = setup({
			order: {
				services: [shippingService()],
				custom_attrs: {deliveryQuote: {fee: "6.00", zoneLabel: "Old", quotedAt: 1}},
			},
			deliveryQuote: vi.fn<CheckoutApiHandler>(quoteReply(outOfRangeQuote)),
		});

		fillAddress(addressSection("Shipping address"));

		const saved = await continueToPayment();

		expect(saved.order.custom_attrs).not.toHaveProperty("deliveryQuote");
	});

	it("discards pending Shipping completions after an address edit or method switch until a fresh submit", async () => {
		const firstQuote = Promise.withResolvers<Response>();
		const secondQuote = Promise.withResolvers<Response>();

		const {continueToPayment, expectNothingSaved, deliveryQuote, expectQuotedAddresses} = setup({
			order: {services: [shippingService()]},
			deliveryQuote: vi.fn<CheckoutApiHandler>(
				quoteReply({status: "ok", fee: "8.00", zoneLabel: "Current zone", distanceKm: 12}),
			)
				.mockImplementationOnce(() => firstQuote.promise)
				.mockImplementationOnce(() => secondQuote.promise),
		});

		const shippingAddress = addressSection("Shipping address");
		fillAddress(shippingAddress);
		fireEvent.click(continueButton());
		await waitFor(() => expect(deliveryQuote).toHaveBeenCalledTimes(1));
		expect(continueButton()).toBeDisabled();

		fireEvent.change(shippingAddress.getByLabelText(/^Address/), {target: {value: "2 Edited St"}});
		firstQuote.resolve(Response.json(outOfRangeQuote));
		await waitFor(() => expect(continueButton()).toBeEnabled());

		expect(shippingAddress.getByLabelText(/^Address/)).toHaveValue("2 Edited St");
		expect(quoteFeedbackAction()).not.toBeInTheDocument();
		expectNothingSaved();

		fireEvent.click(continueButton());
		await waitFor(() => expect(deliveryQuote).toHaveBeenCalledTimes(2));
		expect(continueButton()).toBeDisabled();
		fireEvent.click(screen.getByRole("radio", {name: DELIVERY_OPTION}));
		await chooseDeliveryTime(PAID_SLOT);
		secondQuote.resolve(Response.json(outOfRangeQuote));
		await waitFor(() => expect(continueButton()).toBeEnabled());

		expect(screen.getByRole("radio", {name: DELIVERY_OPTION})).toBeChecked();
		expect(quoteFeedbackAction()).not.toBeInTheDocument();
		expectNothingSaved();

		const {order} = await continueToPayment();
		expectQuotedAddresses([
			expect.objectContaining({street: "123 Main St"}),
			expect.objectContaining({street: "2 Edited St"}),
			expect.objectContaining({street: "2 Edited St"}),
		]);
		expect(order.customer?.addresses[0].address_line_1).toBe("2 Edited St");
		expect(order.services?.[0].service_id).toBe(DELIVERY_ID);
		expect(order.delivery_time).toBe(PAID_SLOT);
		expect(order.custom_attrs.deliveryQuote).toEqual({
			fee: "8.00", zoneLabel: "Current zone", quotedAt: Date.now(),
		});
		expect(quoteFeedbackAction()).not.toBeInTheDocument();
	});

	it("blocks in-range Shipping then saves a fresh Delivery quote after switching and choosing a delivery time", async () => {
		const {continueToPayment, expectNothingSaved, deliveryQuote} = setup({
			order: {services: [shippingService()]},
			deliveryQuote: vi.fn<CheckoutApiHandler>(
				quoteReply({status: "ok", fee: "9.00", zoneLabel: "Fresh zone", distanceKm: 25}),
			).mockImplementationOnce(quoteReply(localQuote)),
		});

		fillAddress(addressSection("Shipping address"));
		fireEvent.click(continueButton());

		expect(await screen.findByRole("alert")).toHaveTextContent("within our local delivery area");
		expectNothingSaved();

		fireEvent.click(screen.getByRole("button", {name: "Switch to Delivery"}));
		await waitFor(() => expect(screen.getByRole("radio", {name: DELIVERY_OPTION})).toBeChecked());
		expect(quoteFeedbackAction()).not.toBeInTheDocument();
		expectNothingSaved();

		await chooseDeliveryTime(PAID_SLOT);

		const saved = await continueToPayment();

		expect(deliveryQuote).toHaveBeenCalledTimes(2);
		expect(saved.order.services?.[0].service_id).toBe(DELIVERY_ID);
		expect(saved.order.delivery_time).toBe(PAID_SLOT);
		expect(saved.order.custom_attrs.deliveryQuote).toEqual({
			fee: "9.00", zoneLabel: "Fresh zone", quotedAt: Date.now(),
		});
		expectSavedShippingFee(saved, "9.00", 0.45);
		expect(quoteFeedbackAction()).not.toBeInTheDocument();
	});

	it("switches a paid shipping order to pickup and clears stale payment and shipping totals", async () => {
		const {continueToPayment, store} = setup({
			order: {
				customer: completeCustomer({
					addresses: [completeShippingAddress({first_name: "Old", last_name: "Ship"})],
				}),
				services: [shippingService()],
				paid_at: "2026-05-23T12:00:00.000Z",
				payment_method_id: CREDIT_CARD_PAYMENT_METHOD,
				paymentMethod: {payment_method_id: CREDIT_CARD_PAYMENT_METHOD, title: "Credit Card"},
				tip: "5.00",
				delivery_time: PAID_SLOT,
				service_total_price: "6.00",
				tax_amount: "0.30",
				total_price: "16.30",
				custom_attrs: {
					checkoutCompleted: true,
					shippingRate: "6.00",
					originalShippingRate: "6.00",
					shippingTax: "0.30",
					freeShippingApplied: false,
				},
			},
			total: totalWith({
				price: "16.30",
				servicesSubTotal: {qty: 1, price: "6.00"},
				tax: {itemsWithTax: [], shipping: {shippingTaxes: "0.30"}, totalTaxAmount: "0.30"},
			}),
		});

		fireEvent.click(screen.getByRole("radio", {name: PICKUP_OPTION}));

		const {order, total} = await continueToPayment();

		expect(order.customer?.addresses).toEqual([]);
		expect(order.services?.[0]).toEqual(
			expect.objectContaining({
				service_id: SELF_PICKUP_ID,
				is_delivery: false,
				total_price: "0.00",
			}),
		);
		expect(order.paid_at).toBeNull();
		expect(order.payment_method_id).toBeNull();
		expect(order.paymentMethod).toBeUndefined();
		expect(order.tip).toBeUndefined();
		expect(order.delivery_time).toBeUndefined();
		expect(order.custom_attrs.checkoutCompleted).toBeUndefined();
		expect(order.service_total_price).toBe("0.00");
		expect(order.custom_attrs.shippingRate).toBe("0.00");
		expect(order.custom_attrs.shippingTax).toBe(0);
		expect(total.servicesSubTotal.price).toBe("0.00");
		expect(total.tax.shipping.shippingTaxes).toBe("0");
		expect(total.tax.totalTaxAmount).toBe("0");
		expect(total.price).toBe("10.00");
		expect(store.getState().app.order).toEqual(order);
		expect(store.getState().app.total).toEqual(total);
	});

	it("persists submitted shipping names and keeps billing names from the billing form", async () => {
		const {continueToPayment} = setup({
			order: {services: [shippingService()]},
			deliveryQuote: vi.fn<CheckoutApiHandler>(quoteReply(outOfRangeQuote)),
		});

		fillAddress(addressSection("Shipping address"), {
			firstName: "Submitted",
			lastName: "Recipient",
		});
		const billingAddress = addressSection("Billing address");
		fireEvent.change(billingAddress.getByLabelText(/^First name/), {target: {value: "Billing"}});
		fireEvent.change(billingAddress.getByLabelText(/^Last name/), {target: {value: "Payer"}});

		const {order} = await continueToPayment();
		const savedAddress = (type: TAddressType) => order.customer?.addresses.find((address) => address.type === type);

		expect(savedAddress(TAddressType.billing)).toEqual(
			expect.objectContaining({first_name: "Billing", last_name: "Payer"}),
		);
		expect(savedAddress(TAddressType.shipping)).toEqual(
			expect.objectContaining({first_name: "Submitted", last_name: "Recipient"}),
		);
		expect(savedAddress(TAddressType.shipping)).not.toHaveProperty("phone");
		expect(savedAddress(TAddressType.billing)).not.toHaveProperty("phone");
	});
});
