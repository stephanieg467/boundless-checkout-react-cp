import {fireEvent, screen, waitFor} from "@testing-library/react";
import {vi} from "vitest";
import {
	cartItemWith,
	deliveryService,
	orderWith,
	shippingService,
	stepperWith,
	totalWith,
} from "../../__tests__/checkoutPageTestUtils";
import {renderCheckout, stubCheckoutApi} from "../../__tests__/checkoutTestHarness";
import {DELIVERY_ID, SHIPPING_COST} from "../../constants";
import {getCheckoutData, setLocalStorageCheckoutData} from "../../hooks/checkoutData";
import type {DeliveryTimeSlot} from "../../lib/deliveryTimes";
import type {CovaCartItem} from "../../types/cart";
import {TCheckoutStep} from "../../types/common";
import type {IOrderWithCustmAttr, ITotal} from "../../types/Order";
import DeliveryDetailsForm from "./DeliveryDetailsForm";

const REGULAR_PAID_SLOT = "10am - 11am";

const REGULAR_FREE_SLOT = "12pm - 1pm";

const DROP_SHIP_PAID_SLOT = "2pm - 3pm";

const DROP_SHIP_FREE_SLOT = "4pm - 5pm";

// Regular items arrive on Wednesday and drop-ship items on Friday, the day the storefront returns.
const deliveryTimes: DeliveryTimeSlot[] = [
	{days: ["Wednesday"], timeStart: "10:00", timeEnd: "11:00", applyDeliveryFee: true},
	{days: ["Wednesday"], timeStart: "12:00", timeEnd: "13:00", applyDeliveryFee: false, asapDeliveryAvailable: true},
	{days: ["Friday"], timeStart: "14:00", timeEnd: "15:00", applyDeliveryFee: true},
	{days: ["Friday"], timeStart: "16:00", timeEnd: "17:00", applyDeliveryFee: false},
];

const regularItem = cartItemWith({product: {ProductId: "regular", Name: "Regular product"}});

const dropShipItem = cartItemWith({
	product: {
		ProductId: "drop-ship",
		Name: "Drop-ship product",
		ProductSpecifications: [{DisplayName: "Is Drop Shipping Inventory", Unit: "", Value: "Yes"}],
	},
});

const quotedFee = "6.00";

const checkoutTotalsForRate = (shippingRate: string) => {
	const shippingTax = Math.round(Number(shippingRate) * 0.05 * 100) / 100;
	const totalTax = 1 + shippingTax;

	return totalWith({
		price: (10 + totalTax + Number(shippingRate)).toFixed(2),
		servicesSubTotal: {price: shippingRate, qty: 1},
		tax: {
			itemsWithTax: [],
			shipping: {shippingTaxes: shippingTax.toString()},
			totalTaxAmount: totalTax.toString(),
		},
	});
};

const setup = ({
	items = [dropShipItem],
	order: orderOverrides,
	staleShippingRate = quotedFee,
	total = checkoutTotalsForRate(staleShippingRate),
}: {
	items?: CovaCartItem[];
	order?: Partial<IOrderWithCustmAttr>;
	staleShippingRate?: string;
	total?: ITotal;
} = {}) => {
	const staleTotal = checkoutTotalsForRate(staleShippingRate);

	const order = orderWith({
		tax_amount: staleTotal.tax.totalTaxAmount,
		total_price: staleTotal.price,
		service_total_price: staleShippingRate,
		servicesSubTotal: {price: staleShippingRate, qty: 1},
		services: [deliveryService({total_price: staleShippingRate})],
		custom_attrs: {
			shippingRate: staleShippingRate,
			originalShippingRate: quotedFee,
			shippingTax: Number(staleTotal.tax.shipping.shippingTaxes),
			freeShippingApplied: staleShippingRate === "0.00",
			deliveryQuote: {fee: quotedFee, zoneLabel: "15–30 km", quotedAt: Date.now()},
		},
		...orderOverrides,
	});

	stubCheckoutApi({
		"/api/deliveryTimes": () => Response.json(deliveryTimes),
		"/api/dropShipDate": () => Response.json({date: "2026-07-10"}),
	});
	setLocalStorageCheckoutData({order, total});

	const {store} = renderCheckout(<DeliveryDetailsForm />, {
		app: {
			order,
			total,
			items,
			stepper: stepperWith({
				currentStep: TCheckoutStep.deliveryDetails,
				steps: [
					TCheckoutStep.contactInfo,
					TCheckoutStep.shippingAddress,
					TCheckoutStep.deliveryDetails,
					TCheckoutStep.paymentMethod,
				],
				filledSteps: [TCheckoutStep.contactInfo, TCheckoutStep.shippingAddress],
			}),
		},
	});

	const continueToPayment = async () => {
		fireEvent.click(screen.getByRole("button", {name: "Continue to payment"}));
		await waitFor(() => {
			expect(store.getState().app.stepper?.currentStep).toBe(TCheckoutStep.paymentMethod);
		});

		return savedCheckout();
	};

	return {order, total, continueToPayment};
};

const savedCheckout = () => {
	const {order, total} = getCheckoutData() ?? {};

	if (!order || !total) throw new Error("Expected a saved order and total");

	return {order, total};
};

const chooseDropShipTime = async (label: string) => {
	await screen.findByRole("option", {name: new RegExp(`^${label}`)});
	fireEvent.change(screen.getByRole("combobox", {name: "Delivery time"}), {target: {value: label}});
};

const expectSavedDeliveryTotals = ({
	saved: {order, total},
	expectedRate,
	expectedShippingTax,
	expectedTotalPrice,
}: {
	saved: ReturnType<typeof savedCheckout>;
	expectedRate: string;
	expectedShippingTax: number;
	expectedTotalPrice: string;
}) => {
	expect(order.service_total_price).toBe(expectedRate);
	expect(order.servicesSubTotal?.price).toBe(expectedRate);
	expect(order.services).toEqual([
		expect.objectContaining({service_id: DELIVERY_ID, total_price: expectedRate}),
	]);
	expect(order.custom_attrs.shippingRate).toBe(expectedRate);
	expect(order.custom_attrs.originalShippingRate).toBe(quotedFee);
	expect(order.custom_attrs.shippingTax).toBe(expectedShippingTax);
	expect(order.custom_attrs.freeShippingApplied).toBe(expectedRate === "0.00");
	expect(order.custom_attrs.deliveryQuote).toEqual({fee: quotedFee, zoneLabel: "15–30 km", quotedAt: Date.now()});
	expect(total.servicesSubTotal.price).toBe(expectedRate);
	expect(total.tax.shipping.shippingTaxes).toBe(expectedShippingTax.toString());
	expect(Number(order.tax_amount)).toBeCloseTo(1 + expectedShippingTax);
	expect(Number(total.tax.totalTaxAmount)).toBeCloseTo(1 + expectedShippingTax);
	expect(order.total_price).toBe(expectedTotalPrice);
	expect(total.price).toBe(expectedTotalPrice);
};

describe("DeliveryDetailsForm drop-ship delivery details", () => {
	beforeEach(() => {
		// Wednesday, 8am in Vancouver.
		vi.useFakeTimers({toFake: ["Date"], now: new Date("2026-07-08T15:00:00Z")});
	});

	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
		localStorage.clear();
	});

	it.each([
		{
			selectedSlot: DROP_SHIP_FREE_SLOT,
			staleShippingRate: quotedFee,
			expectedRate: "0.00",
			expectedShippingTax: 0,
			expectedTotalPrice: "11.00",
		},
		{
			selectedSlot: DROP_SHIP_PAID_SLOT,
			staleShippingRate: "0.00",
			expectedRate: quotedFee,
			expectedShippingTax: 0.3,
			expectedTotalPrice: "17.30",
		},
	])(
		"saves the drop-ship delivery time and date and recalculates drop-ship-only Delivery totals for $selectedSlot",
		async ({
			selectedSlot,
			staleShippingRate,
			expectedRate,
			expectedShippingTax,
			expectedTotalPrice,
		}) => {
			const {continueToPayment} = setup({staleShippingRate});
			await chooseDropShipTime(selectedSlot);

			const saved = await continueToPayment();

			expect(saved.order.drop_ship_delivery_time).toBe(selectedSlot);
			expect(saved.order.drop_ship_delivery_date).toBe("Friday, July 10, 2026");
			expectSavedDeliveryTotals({
				saved,
				expectedRate,
				expectedShippingTax,
				expectedTotalPrice,
			});
		},
	);

	it.each([
		{itemsSubtotal: "99.99", expectedRate: quotedFee, expectedShippingTax: 0.3, expectedTotalPrice: "107.29"},
		{itemsSubtotal: "100.00", expectedRate: "0.00", expectedShippingTax: 0, expectedTotalPrice: "101.00"},
	])("keeps the subtotal waiver consistent after selecting paid slots at $itemsSubtotal", async ({
		itemsSubtotal, expectedRate, expectedShippingTax, expectedTotalPrice,
	}) => {
		const {continueToPayment} = setup({
			items: [regularItem, dropShipItem],
			staleShippingRate: expectedRate,
			order: {delivery_time: REGULAR_PAID_SLOT, total_price: expectedTotalPrice},
			total: {
				...checkoutTotalsForRate(expectedRate),
				price: expectedTotalPrice,
				itemsSubTotal: {price: itemsSubtotal, qty: 2},
			},
		});

		await chooseDropShipTime(DROP_SHIP_PAID_SLOT);

		const saved = await continueToPayment();

		expectSavedDeliveryTotals({saved, expectedRate, expectedShippingTax, expectedTotalPrice});
	});

	it("does not recalculate local Delivery fees for Shipping orders", async () => {
		const {order, total, continueToPayment} = setup({
			items: [regularItem, dropShipItem],
			staleShippingRate: SHIPPING_COST,
			total: totalWith({
				price: "16.30",
				servicesSubTotal: {price: SHIPPING_COST, qty: 1},
				tax: {itemsWithTax: [], shipping: {shippingTaxes: "0.3"}, totalTaxAmount: "0.3"},
			}),
			order: {
				delivery_time: REGULAR_PAID_SLOT,
				drop_ship_delivery_time: DROP_SHIP_PAID_SLOT,
				services: [shippingService({total_price: SHIPPING_COST})],
				tax_amount: "0.3",
				total_price: "16.30",
				custom_attrs: {
					shippingRate: SHIPPING_COST,
					originalShippingRate: SHIPPING_COST,
					shippingTax: 0.3,
					freeShippingApplied: false,
				},
			},
		});

		expect(screen.queryByText(/Delivery zone:/)).not.toBeInTheDocument();

		const saved = await continueToPayment();

		expect(saved.order).toEqual(order);
		expect(saved.total).toEqual(total);
	});

	it.each([
		{
			regularSlot: REGULAR_FREE_SLOT,
			dropShipSlot: DROP_SHIP_PAID_SLOT,
			expectedRate: quotedFee,
			expectedShippingTax: 0.3,
			expectedTotalPrice: "17.30",
		},
		{
			regularSlot: REGULAR_FREE_SLOT,
			dropShipSlot: DROP_SHIP_FREE_SLOT,
			expectedRate: "0.00",
			expectedShippingTax: 0,
			expectedTotalPrice: "11.00",
		},
	])(
		"recalculates mixed Delivery totals from the Shipping regular slot and Delivery Details drop-ship slot ($regularSlot / $dropShipSlot)",
		async ({
			regularSlot,
			dropShipSlot,
			expectedRate,
			expectedShippingTax,
			expectedTotalPrice,
		}) => {
			const {continueToPayment} = setup({
				items: [regularItem, dropShipItem],
				order: {delivery_time: regularSlot},
				staleShippingRate: expectedRate === quotedFee ? "0.00" : quotedFee,
			});

			await chooseDropShipTime(dropShipSlot);

			const saved = await continueToPayment();

			expect(saved.order.delivery_time).toBe(regularSlot);
			expect(saved.order.drop_ship_delivery_time).toBe(dropShipSlot);
			expectSavedDeliveryTotals({
				saved,
				expectedRate,
				expectedShippingTax,
				expectedTotalPrice,
			});
		},
	);
});
