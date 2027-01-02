import {vi} from "vitest";
import {getCheckoutStepWarning} from "../lib/checkoutGuards";
import {getCheckoutData, setLocalStorageCheckoutData} from "../hooks/checkoutData";
import {setCart} from "../hooks/getCartOrRetrieve";
import {initCheckoutByCart} from "../redux/actions/checkout";
import type {IAppState} from "../redux/reducers/app";
import type {CovaCartItem} from "../types/cart";
import {TCheckoutStep} from "../types/common";
import type {IOrderDiscount, IOrderWithCustmAttr} from "../types/Order";
import {
	cartItemWith,
	completeCustomer,
	completeShippingAddress,
	deliveryService,
	orderWith,
	pickupService,
	stepperWith,
	totalWith,
} from "./checkoutPageTestUtils";
import {
	createCheckoutStore,
	stubCheckoutApi,
	type CheckoutApiHandler,
} from "./checkoutTestHarness";

const regularItem = cartItemWith();

const dropShipItem = cartItemWith({
	product: {
		ProductSpecifications: [{DisplayName: "Is Drop Shipping Inventory", Unit: "", Value: "Yes"}],
	},
});

const saveCart = (items: CovaCartItem[]) =>
	setCart({id: "cart-1", items, total: {total: "10.00", qty: 1}});

const makeOrder = (overrides: Partial<IOrderWithCustmAttr> = {}) => orderWith({
	id: "cart-1",
	service_total_price: "0.00",
	total_price: "10.00",
	tip: "0.00",
	discounts: [],
	tax_amount: "0.00",
	services: [pickupService()],
	...overrides,
});

const makeStore = (currentStep: TCheckoutStep, appOverrides: Partial<IAppState> = {}) =>
	createCheckoutStore({
		isInited: false,
		cartId: "cart-1",
		stepper: stepperWith({currentStep}),
		...appOverrides,
	});

const dispatchInitCheckout = async (
	store: ReturnType<typeof makeStore>,
	config: Parameters<typeof initCheckoutByCart>[0] = {},
) => {
	await store.dispatch(initCheckoutByCart(config));

	return store.getState().app;
};

describe("initCheckoutByCart", () => {
	beforeEach(() => {
		saveCart([regularItem]);
		stubCheckoutApi({"/api/covaTaxes": () => Response.json("0.00")});
	});

	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
		localStorage.clear();
	});

	it("fetches taxes and builds fallback order and total tax summaries when checkout data has no tax amount", async () => {
		const covaTaxes = vi.fn<CheckoutApiHandler>(() => Response.json("1.23"));
		stubCheckoutApi({"/api/covaTaxes": covaTaxes});

		const appState = await dispatchInitCheckout(makeStore(TCheckoutStep.contactInfo));

		expect(covaTaxes).toHaveBeenCalledWith(JSON.stringify({cartItems: [regularItem]}));
		expect(appState.order).toMatchObject({
			id: "cart-1",
			tax_amount: "1.23",
			total_price: "11.23",
			custom_attrs: {
				shippingTax: "0.00",
				serviceRate: "0.00",
				checkoutInited: true,
			},
		});
		expect(appState.order?.tax_calculations).toMatchObject({
			price: "1.23",
			itemsSubTotal: {
				price: "10.00",
				qty: 1,
			},
			discount: "0",
			tax: {
				totalTaxAmount: "1.23",
				itemsWithTax: [regularItem],
				shipping: {
					shippingTaxes: undefined,
				},
			},
			servicesSubTotal: {
				price: 0,
				qty: 0,
			},
		});
		expect(appState.total).toMatchObject({
			price: "11.23",
			tax: {
				totalTaxAmount: "1.23",
				itemsWithTax: [regularItem],
			},
		});
	});

	it("sets the checkout initialization error and aborts when tax lookup fails", async () => {
		const covaTaxes = vi.fn<CheckoutApiHandler>(() => Promise.reject(new Error("tax service unavailable")));
		const onCheckoutInited = vi.fn();
		stubCheckoutApi({"/api/covaTaxes": covaTaxes});
		vi.spyOn(console, "error").mockImplementation(() => {});

		const appState = await dispatchInitCheckout(
			makeStore(TCheckoutStep.contactInfo),
			{onCheckoutInited},
		);

		expect(covaTaxes).toHaveBeenCalledWith(JSON.stringify({cartItems: [regularItem]}));
		expect(appState.globalError).toBe(
			"Cannot initialize checkout. Please go back to the cart and try again.",
		);
		expect(appState.isInited).toBe(false);
		expect(appState.order).toBeUndefined();
		expect(appState.total).toBeUndefined();
		expect(onCheckoutInited).not.toHaveBeenCalled();
	});

	it("shows the contact step before tax arrives, and saves and reports checkout only once it has", async () => {
		const {promise: taxReply, resolve: sendTax} = Promise.withResolvers<Response>();
		const onCheckoutInited = vi.fn();
		stubCheckoutApi({"/api/covaTaxes": () => taxReply});
		const store = makeStore(TCheckoutStep.contactInfo, {stepper: undefined});

		const initialization = store.dispatch(initCheckoutByCart({onCheckoutInited}));

		expect(store.getState().app).toMatchObject({
			isInited: false,
			items: [regularItem],
			stepper: {currentStep: TCheckoutStep.contactInfo},
		});
		expect(getCheckoutData()).toBeNull();
		expect(onCheckoutInited).not.toHaveBeenCalled();

		sendTax(Response.json("1.23"));
		await initialization;

		expect(store.getState().app.isInited).toBe(true);
		expect(getCheckoutData()?.total?.price).toBe("11.23");
		expect(onCheckoutInited).toHaveBeenCalledTimes(1);
	});

	it("sets the checkout initialization error and saves nothing when the tax API returns an HTTP error", async () => {
		stubCheckoutApi({
			"/api/covaTaxes": () => Response.json({message: "tax service unavailable"}, {status: 500}),
		});
		vi.spyOn(console, "error").mockImplementation(() => {});

		const appState = await dispatchInitCheckout(makeStore(TCheckoutStep.contactInfo));

		expect(appState.globalError).toBe(
			"Cannot initialize checkout. Please go back to the cart and try again.",
		);
		expect(appState.isInited).toBe(false);
		expect(getCheckoutData()).toBeNull();
	});

	it("clears the error from an earlier visit when checkout starts again", async () => {
		const appState = await dispatchInitCheckout(
			makeStore(TCheckoutStep.contactInfo, {globalError: "Cannot initialize checkout."}),
		);

		expect(appState.globalError).toBeNull();
		expect(appState.isInited).toBe(true);
	});

	it("reuses persisted tax data and total without calling the tax API", async () => {
		const covaTaxes = vi.fn<CheckoutApiHandler>(() => Response.json("9.99"));
		stubCheckoutApi({"/api/covaTaxes": covaTaxes});

		const tax = {
			totalTaxAmount: "2.34",
			itemsWithTax: [],
			shipping: {shippingTaxes: "0.34"},
		};

		const taxCalculations = totalWith({price: "2.34", tax});
		const persistedTotal = totalWith({price: "12.34", tax});
		setLocalStorageCheckoutData({
			order: makeOrder({
				tax_amount: "2.34",
				total_price: "12.34",
				tax_calculations: taxCalculations,
			}),
			total: persistedTotal,
		});

		const appState = await dispatchInitCheckout(makeStore(TCheckoutStep.contactInfo));

		expect(covaTaxes).not.toHaveBeenCalled();
		expect(appState.order?.tax_amount).toBe("2.34");
		expect(appState.order?.total_price).toBe("12.34");
		expect(appState.order?.tax_calculations).toEqual(taxCalculations);
		expect(appState.total).toEqual(persistedTotal);
	});

	it("preserves persisted order fields and merges custom attribute defaults", async () => {
		const customer = completeCustomer();
		const services = [pickupService()];

		const discounts: IOrderDiscount[] = [
			{discount_id: "discount-1", title: "Loyalty discount", discount_type: "fixed", value: "1.00"},
		];

		setLocalStorageCheckoutData({
			order: makeOrder({
				payment_method_id: "payment-method-1",
				paid_at: "2026-01-02T00:00:00.000Z",
				service_total_price: "4.00",
				total_price: "14.00",
				tip: "2.00",
				delivery_time: "2026-01-03T10:00:00.000Z",
				delivery_date: "Saturday, January 3, 2026",
				drop_ship_delivery_time: "2026-01-04T10:00:00.000Z",
				drop_ship_delivery_date: "Sunday, January 4, 2026",
				discount_for_order: "1.00",
				discounts,
				tax_amount: "1.00",
				customer,
				services,
				custom_attrs: {
					shippingTax: "0.45",
					loyaltyId: "loyalty-1",
				},
			}),
			total: undefined,
		});

		const store = makeStore(TCheckoutStep.contactInfo, {
			order: makeOrder({created_at: "2025-12-31T00:00:00.000Z"}),
		});

		const appState = await dispatchInitCheckout(store);

		expect(appState.order).toMatchObject({
			payment_method_id: "payment-method-1",
			paid_at: "2026-01-02T00:00:00.000Z",
			service_total_price: "4.00",
			total_price: "14.00",
			tip: "2.00",
			delivery_time: "2026-01-03T10:00:00.000Z",
			delivery_date: "Saturday, January 3, 2026",
			drop_ship_delivery_time: "2026-01-04T10:00:00.000Z",
			drop_ship_delivery_date: "Sunday, January 4, 2026",
			discount_for_order: "1.00",
			tax_amount: "1.00",
			created_at: "2025-12-31T00:00:00.000Z",
			custom_attrs: {
				shippingTax: "0.45",
				serviceRate: "0.00",
				loyaltyId: "loyalty-1",
				checkoutInited: true,
			},
		});
		expect(appState.order?.discounts).toEqual(discounts);
		expect(appState.order?.customer).toEqual(customer);
		expect(appState.order?.services).toEqual(services);
	});

	it("adds the delivery details step for drop-ship items and blocks payment until it is complete", async () => {
		saveCart([dropShipItem]);
		setLocalStorageCheckoutData({order: makeOrder(), total: undefined});

		const appState = await dispatchInitCheckout(makeStore(TCheckoutStep.paymentMethod));

		expect(appState.stepper?.steps).toEqual([
			TCheckoutStep.contactInfo,
			TCheckoutStep.shippingAddress,
			TCheckoutStep.deliveryDetails,
			TCheckoutStep.paymentMethod,
		]);
		expect(appState.stepper?.currentStep).toBe(TCheckoutStep.deliveryDetails);
		expect(appState.stepWarning).toEqual(
			getCheckoutStepWarning(TCheckoutStep.deliveryDetails),
		);
	});

	it("normalizes a current step ahead of incomplete contact back to contactInfo and sets the contact warning", async () => {
		setLocalStorageCheckoutData({
			order: makeOrder({customer: undefined, services: []}),
			total: undefined,
		});

		const appState = await dispatchInitCheckout(makeStore(TCheckoutStep.paymentMethod));

		expect(appState.stepper?.currentStep).toBe(TCheckoutStep.contactInfo);
		expect(appState.stepWarning).toEqual(getCheckoutStepWarning(TCheckoutStep.contactInfo));
	});

	it("keeps the contact warning when checkout restarts before tax arrives", async () => {
		const {promise: tax, resolve: sendTax} = Promise.withResolvers<string>();
		const firstRun = new AbortController();
		const onCheckoutInited = vi.fn();
		const contactWarning = getCheckoutStepWarning(TCheckoutStep.contactInfo);
		stubCheckoutApi({"/api/covaTaxes": async () => Response.json(await tax)});
		setLocalStorageCheckoutData({
			order: makeOrder({customer: undefined, services: [], tax_amount: null}),
			total: undefined,
		});
		const store = makeStore(TCheckoutStep.paymentMethod);

		const interrupted = store.dispatch(initCheckoutByCart({signal: firstRun.signal}));
		firstRun.abort();
		const restarted = store.dispatch(initCheckoutByCart({onCheckoutInited}));

		expect(store.getState().app.stepWarning).toEqual(contactWarning);

		sendTax("1.23");
		await Promise.all([interrupted, restarted]);

		expect(store.getState().app.stepWarning).toEqual(contactWarning);
		expect(onCheckoutInited).toHaveBeenCalledWith(expect.objectContaining({stepWarning: contactWarning}));
	});

	it("does not repeat the contact warning on a new visit after the shopper left before tax arrived", async () => {
		const {promise: tax, resolve: sendTax} = Promise.withResolvers<string>();
		const firstVisit = new AbortController();
		stubCheckoutApi({"/api/covaTaxes": async () => Response.json(await tax)});
		setLocalStorageCheckoutData({
			order: makeOrder({customer: undefined, services: [], tax_amount: null}),
			total: undefined,
		});
		const store = makeStore(TCheckoutStep.paymentMethod);

		const abandoned = store.dispatch(initCheckoutByCart({signal: firstVisit.signal}));
		firstVisit.abort();
		sendTax("1.23");
		await abandoned;

		const appState = await dispatchInitCheckout(store);

		expect(appState.stepper?.currentStep).toBe(TCheckoutStep.contactInfo);
		expect(appState.stepWarning).toBeNull();
	});

	it("normalizes a current step ahead of incomplete shipping back to shippingAddress and sets the shipping warning", async () => {
		setLocalStorageCheckoutData({
			order: makeOrder({customer: completeCustomer(), services: []}),
			total: undefined,
		});

		const appState = await dispatchInitCheckout(makeStore(TCheckoutStep.paymentMethod));

		expect(appState.stepper?.currentStep).toBe(TCheckoutStep.shippingAddress);
		expect(appState.stepWarning).toEqual(getCheckoutStepWarning(TCheckoutStep.shippingAddress));
	});

	describe("restored Delivery at paymentMethod", () => {
		it.each([
			{
				label: "missing",
				age: undefined,
				expectedStep: TCheckoutStep.shippingAddress,
				expectedWarning: getCheckoutStepWarning(TCheckoutStep.shippingAddress),
			},
			{
				label: "9-hour-old",
				age: 9 * 60 * 60 * 1000,
				expectedStep: TCheckoutStep.shippingAddress,
				expectedWarning: getCheckoutStepWarning(TCheckoutStep.shippingAddress),
			},
			{
				label: "fresh",
				age: 60 * 60 * 1000,
				expectedStep: TCheckoutStep.paymentMethod,
				expectedWarning: null,
			},
		])("returns to shipping only when the quote is invalid ($label)", async ({age, expectedStep, expectedWarning}) => {
			saveCart([dropShipItem]);
			setLocalStorageCheckoutData({
				order: makeOrder({
					customer: completeCustomer({addresses: [completeShippingAddress()]}),
					services: [deliveryService()],
					custom_attrs: age === undefined ? {} : {
						deliveryQuote: {fee: "6.00", zoneLabel: "15–30 km", quotedAt: Date.now() - age},
					},
				}),
				total: undefined,
			});

			const store = makeStore(TCheckoutStep.paymentMethod, {
				stepper: stepperWith({
					currentStep: TCheckoutStep.paymentMethod,
					filledSteps: [TCheckoutStep.contactInfo, TCheckoutStep.shippingAddress, TCheckoutStep.deliveryDetails],
					steps: [TCheckoutStep.contactInfo, TCheckoutStep.shippingAddress, TCheckoutStep.deliveryDetails, TCheckoutStep.paymentMethod],
				}),
			});

			const appState = await dispatchInitCheckout(store);

			expect(appState.stepper?.currentStep).toBe(expectedStep);
			expect(appState.stepWarning).toEqual(expectedWarning);
		});
	});

	it("normalizes a persisted drop-ship-only currentStep when the recomputed flow no longer includes it", async () => {
		setLocalStorageCheckoutData({
			order: makeOrder({customer: completeCustomer(), services: [pickupService()]}),
			total: undefined,
		});

		const appState = await dispatchInitCheckout(makeStore(TCheckoutStep.deliveryDetails));

		expect(appState.stepper?.steps).not.toContain(TCheckoutStep.deliveryDetails);
		expect(appState.stepper?.currentStep).toBe(TCheckoutStep.paymentMethod);
		expect(appState.stepper?.steps).toContain(appState.stepper?.currentStep);
		expect(appState.stepWarning).toBeNull();
	});
});
