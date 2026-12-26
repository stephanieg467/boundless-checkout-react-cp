import type {ReactNode} from "react";
import {renderHook} from "@testing-library/react";
import {Provider} from "react-redux";
import {getCheckoutData, setLocalStorageCheckoutData} from "../hooks/checkoutData";
import {useCreditCardPaymentOutcome} from "../hooks/useCreditCardPaymentOutcome";
import {orderWith, totalWith} from "./checkoutPageTestUtils";
import {createCheckoutStore} from "./checkoutTestHarness";

const renderPaymentOutcomeHook = (store: ReturnType<typeof createCheckoutStore>) =>
	renderHook(() => useCreditCardPaymentOutcome(), {
		wrapper: ({children}: {children: ReactNode}) => <Provider store={store}>{children}</Provider>,
	});

describe("useCreditCardPaymentOutcome", () => {
	afterEach(() => {
		localStorage.clear();
	});

	it("records approved credit-card PaymentOutcome in localStorage and Redux", () => {
		const order = orderWith({total_price: "100.00", tip: "0.00"});
		const total = totalWith({price: "100.00"});
		setLocalStorageCheckoutData({order, total});
		const store = createCheckoutStore({order, total});
		const {result} = renderPaymentOutcomeHook(store);

		const updated = result.current.recordApprovedPayment({
			paidAt: "2026-05-23T12:00:00.000Z",
			tip: "5",
		});

		const paidSession = {
			order: expect.objectContaining({
				paid_at: "2026-05-23T12:00:00.000Z",
				tip: "5",
				total_price: "105.00",
			}),
			total: expect.objectContaining({price: "105.00"}),
		};

		expect(updated).toEqual(paidSession);
		expect(getCheckoutData()).toEqual({...paidSession, items: []});
		expect(store.getState().app).toMatchObject(paidSession);
	});

	it("refuses to record an approved payment when the CheckoutSession has no order or total", () => {
		setLocalStorageCheckoutData({order: undefined, total: undefined});
		const savedCheckoutData = getCheckoutData();
		const store = createCheckoutStore();
		const initialState = store.getState();
		const {result} = renderPaymentOutcomeHook(store);

		expect(() => result.current.recordApprovedPayment({
			paidAt: "2026-05-23T12:00:00.000Z",
			tip: "5",
		})).toThrow("Cannot record credit-card payment outcome without an order and total.");

		expect(getCheckoutData()).toEqual(savedCheckoutData);
		expect(store.getState()).toBe(initialState);
	});
});
