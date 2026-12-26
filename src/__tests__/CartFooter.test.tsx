import {screen} from "@testing-library/react";
import CartFooter from "../components/cart/CartFooter";
import {SHIPPING_DELIVERY_ID, SHIPPING_DELIVERY_INFO} from "../constants";
import {setLocalStorageCheckoutData} from "../hooks/checkoutData";
import type {IOrderWithCustmAttr, ITotal} from "../types/Order";
import {deliveryService, orderWith, totalWith} from "./checkoutPageTestUtils";
import {renderCheckout} from "./checkoutTestHarness";

const makeOrder = (overrides: Partial<IOrderWithCustmAttr> = {}) =>
	orderWith({total_price: "100.00", tip: "0.00", ...overrides});

const makeTotal = (overrides: Partial<ITotal> = {}) => totalWith({
	price: "100.00",
	itemsSubTotal: {price: "90.00", qty: 1},
	tax: {totalTaxAmount: "10.00", itemsWithTax: [], shipping: {}},
	...overrides,
});

const shippingService = deliveryService({
	service_id: SHIPPING_DELIVERY_ID,
	serviceDelivery: {
		delivery_id: SHIPPING_DELIVERY_ID,
		title: "Shipping",
		text_info: null,
		data: null,
		delivery: SHIPPING_DELIVERY_INFO,
	},
});

describe("CartFooter", () => {
	afterEach(() => {
		localStorage.clear();
	});

	it("renders a tip row when the order has a positive tip", () => {
		renderCheckout(<CartFooter open />, {
			app: {
				order: makeOrder({tip: "5", total_price: "105.00"}),
				total: makeTotal({price: "105.00"}),
			},
		});

		expect(screen.getByText("Tip:")).toBeInTheDocument();
		expect(screen.getByText("$5.00")).toBeInTheDocument();
		expect(screen.getByText("$105.00")).toBeInTheDocument();
	});

	it("ignores negative tip values for total calculations", () => {
		renderCheckout(<CartFooter open />, {
			app: {
				order: makeOrder({tip: "-5.00"}),
				total: makeTotal({price: null}),
			},
		});

		expect(screen.queryByText("Tip:")).not.toBeInTheDocument();
		expect(screen.getByText("$100.00")).toBeInTheDocument(); // fallback total: 90 + 0 + 10 + 0 (tip is clamped)
	});

	it("shows the free shipping badge and struck-through original price when itemsSubTotal >= 100", () => {
		renderCheckout(<CartFooter open />, {
			app: {
				order: makeOrder({services: [shippingService]}),
				total: makeTotal({
					itemsSubTotal: {price: "100.00", qty: 2},
					servicesSubTotal: {price: "4.00", qty: 1},
					price: "104.00",
				}),
			},
		});

		expect(screen.getByText("Shipping:")).toBeInTheDocument();
		expect(screen.getByText("FREE")).toBeInTheDocument();
		expect(screen.getByText("$4.00")).toHaveClass("strikethrough");
	});

	it("shows the regular shipping price when itemsSubTotal < 100", () => {
		renderCheckout(<CartFooter open />, {
			app: {
				order: makeOrder({services: [shippingService]}),
				total: makeTotal({
					itemsSubTotal: {price: "99.00", qty: 1},
					servicesSubTotal: {price: "4.00", qty: 1},
					price: "103.00",
				}),
			},
		});

		expect(screen.getByText("Shipping:")).toBeInTheDocument();
		expect(screen.getByText("$4.00")).toBeInTheDocument();
		expect(screen.queryByText("FREE")).not.toBeInTheDocument();
	});

	it("falls back to data from localStorage when Redux state is missing", () => {
		setLocalStorageCheckoutData({
			order: makeOrder({tip: "8.00", total_price: "108.00"}),
			total: makeTotal({price: "108.00"}),
		});

		renderCheckout(<CartFooter open />);

		expect(screen.getByText("Tip:")).toBeInTheDocument();
		expect(screen.getByText("$8.00")).toBeInTheDocument();
		expect(screen.getByText("$108.00")).toBeInTheDocument();
	});
});
