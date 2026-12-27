import {screen, waitFor} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {vi} from "vitest";
import {
	cartItemWith,
	orderWith,
	productPrice,
	totalWith,
} from "../../__tests__/checkoutPageTestUtils";
import {
	renderCheckout,
	stubCheckoutApi,
	type CheckoutApiHandler,
} from "../../__tests__/checkoutTestHarness";
import {getCheckoutData, setLocalStorageCheckoutData} from "../../hooks/checkoutData";
import {getCartOrRetrieve, setCart} from "../../hooks/getCartOrRetrieve";
import type {Cart} from "../../types/cart";
import type {IOrderWithCustmAttr, ITotal} from "../../types/Order";
import CartDiscountForm from "./CartDiscountForm";

const item = (ProductId: string, price: number, qty = 1) => cartItemWith({
	product: {ProductId, Prices: [productPrice(price)]},
	qty,
	total: (price * qty).toFixed(2),
});

const couponProduct = ({type, amount}: {type: string; amount: string}) => ({
	ProductSpecifications: [
		{DisplayName: "Coupon - Code", Unit: "", Value: "SAVE20"},
		{DisplayName: "Coupon - Type", Unit: "", Value: type},
		{DisplayName: "Coupon - Amount", Unit: "", Value: amount},
	],
});

const setup = ({
	cart,
	order,
	total,
	coupon = couponProduct({type: "Percent", amount: "20"}),
	taxes = "4.16",
}: {
	cart: Cart;
	order: IOrderWithCustmAttr;
	total: ITotal;
	coupon?: ReturnType<typeof couponProduct>;
	taxes?: string;
}) => {
	const covaTaxes = vi.fn<CheckoutApiHandler>(() => Response.json(taxes));
	stubCheckoutApi({
		"/api/covaCpn": () => Response.json([coupon]),
		"/api/covaCustomer": () => Response.json({}),
		"/api/covaTaxes": covaTaxes,
	});
	setCart(cart);
	setLocalStorageCheckoutData({order, total});

	return {covaTaxes, ...renderCheckout(<CartDiscountForm />, {app: {order, total}})};
};

const submitCoupon = async () => {
	const user = userEvent.setup();
	await user.click(await screen.findByRole("textbox", {name: /Discount code/}));
	await user.paste("SAVE20");
	await user.click(screen.getByRole("button", {name: "Apply"}));
};

describe("CartDiscountForm", () => {
	afterEach(() => {
		vi.unstubAllGlobals();
		localStorage.clear();
	});

	it("persists one allocation from the first original cart snapshot", async () => {
		const originalCart: Cart = {
			id: "original-cart",
			total: {qty: 3, total: "103.97"},
			items: [item("A", 32.54), item("B", 34.92), item("C", 36.51)],
		};

		const {store, covaTaxes} = setup({
			cart: {
				id: "current-cart",
				total: {qty: 3, total: "3.00"},
				items: [item("A", 1), item("B", 1), item("C", 1)],
			},
			order: orderWith({
				tax_calculations: totalWith(),
				custom_attrs: {originalCart, originalSubTotalPrice: "103.97"},
			}),
			total: totalWith({
				price: "3.30",
				itemsSubTotal: {price: "3.00", qty: 3},
				tax: {
					itemsWithTax: [],
					shipping: {shippingTaxes: "0.30"},
					totalTaxAmount: "0.30",
				},
			}),
		});

		await submitCoupon();
		await waitFor(() => expect(store.getState().app.total?.discount).toBe("20.79"));

		const taxRequest: unknown = JSON.parse(covaTaxes.mock.lastCall?.[0] ?? "null");
		expect(taxRequest).toMatchObject({
			cartItems: [
				{total: "26.03", product: {couponPrice: "26.03"}},
				{total: "27.94", product: {couponPrice: "27.94"}},
				{total: "29.21", product: {couponPrice: "29.21"}},
			],
		});

		const savedCart = getCartOrRetrieve();
		expect(savedCart).toMatchObject({
			id: "current-cart",
			total: {total: "83.18"},
			taxAmount: 4.46,
		});
		expect(taxRequest).toEqual({cartItems: savedCart?.items});

		const saved = getCheckoutData();
		expect(saved?.order).toMatchObject({
			discount_for_order: "20.79",
			total_price: "87.64",
			tax_amount: "4.46",
			tax_calculations: {
				itemsSubTotal: {price: "83.18"},
				discount: "20.79",
			},
			custom_attrs: {originalCart, originalSubTotalPrice: "103.97"},
		});
		expect(saved?.total).toMatchObject({
			price: "87.64",
			itemsSubTotal: {price: "83.18"},
			discount: "20.79",
		});
		// Checkout data copies its items from the saved cart, so stale totals here mean the cart was saved too late.
		expect(saved?.items?.map(({total}) => total)).toEqual(["26.03", "27.94", "29.21"]);
		expect(store.getState().app.order).toEqual(saved?.order);
		expect(store.getState().app.total).toEqual(saved?.total);
	});

	it("passes a fully discounted line as zero to tax calculation and storage", async () => {
		const {store, covaTaxes} = setup({
			cart: {
				id: "current-cart",
				total: {qty: 3, total: "30.00"},
				items: [item("A", 10, 3)],
			},
			order: orderWith(),
			total: totalWith({itemsSubTotal: {price: "30.00", qty: 3}}),
			coupon: couponProduct({type: "Fixed", amount: "40"}),
			taxes: "0.00",
		});

		await submitCoupon();
		await waitFor(() => expect(store.getState().app.total?.discount).toBe("30.00"));

		const taxRequest: unknown = JSON.parse(covaTaxes.mock.lastCall?.[0] ?? "null");
		expect(taxRequest).toMatchObject({
			cartItems: [{qty: 3, total: "0.00", product: {couponPrice: "0"}}],
		});
		expect(getCartOrRetrieve()?.items?.[0].total).toBe("0.00");
		expect(getCheckoutData()).toMatchObject({
			order: {
				discount_for_order: "30.00",
				custom_attrs: {originalSubTotalPrice: "30.00"},
			},
			total: {itemsSubTotal: {price: "0.00"}},
		});
	});

	it("shows a form error and performs no writes for invalid allocation input", async () => {
		const {store, covaTaxes} = setup({
			cart: {
				id: "current-cart",
				total: {qty: 2, total: "3.00"},
				items: [item("A", 1), item("B", 1, 0), item("C", 1)],
			},
			order: orderWith(),
			total: totalWith({price: "3.30", itemsSubTotal: {price: "3.00", qty: 2}}),
		});

		const initialState = store.getState();
		const savedCart = getCartOrRetrieve();
		const savedCheckoutData = getCheckoutData();

		await submitCoupon();

		expect(await screen.findByText("Unable to apply coupon")).toBeInTheDocument();
		expect(covaTaxes).not.toHaveBeenCalled();
		expect(getCartOrRetrieve()).toEqual(savedCart);
		expect(getCheckoutData()).toEqual(savedCheckoutData);
		expect(store.getState()).toBe(initialState);
	});
});
