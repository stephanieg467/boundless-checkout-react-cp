import {screen, waitFor} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import dayjs from "dayjs";
import {vi} from "vitest";
import ContactInformationForm from "../components/ContactInformationForm";
import StepRenderer from "../StepRenderer";
import {getCheckoutData, setLocalStorageCheckoutData} from "../hooks/checkoutData";
import {setCart} from "../hooks/getCartOrRetrieve";
import {TCheckoutStep} from "../types/common";
import type {ICustomCustomer} from "../types/Order";
import {
	cartItemWith,
	completeCustomer,
	completeShippingAddress,
	orderWith,
	pickupService,
	stepperWith,
	totalWith,
} from "./checkoutPageTestUtils";
import {renderCheckout, stubCheckoutApi} from "./checkoutTestHarness";

const setup = (customer: Partial<ICustomCustomer>) => {
	const order = orderWith({
		customer: completeCustomer({
			addresses: [completeShippingAddress({first_name: "Old", last_name: "Address"})],
			...customer,
		}),
		services: [pickupService()],
		service_total_price: "5.00",
		tax_amount: "10.00",
		total_price: "100.00",
		tip: "5.00",
		custom_attrs: {
			checkoutCompleted: true,
			shippingRate: "12.00",
			shippingTax: "1.00",
		},
	});

	const total = totalWith({
		price: "100.00",
		itemsSubTotal: {price: "85.00", qty: 1},
		servicesSubTotal: {price: "5.00", qty: 1},
		tax: {
			itemsWithTax: [],
			shipping: {shippingTaxes: "1.00"},
			totalTaxAmount: "10.00",
		},
	});

	setLocalStorageCheckoutData({order, total});

	return renderCheckout(<ContactInformationForm />, {
		app: {
			order,
			total,
			stepper: stepperWith({currentStep: TCheckoutStep.contactInfo}),
		},
	});
};

describe("ContactInformationForm - progress invalidation on save", () => {
	afterEach(() => {
		localStorage.clear();
	});

	it("clears stale services/addresses/progress and moves to shipping with the reset order and total on save", async () => {
		const user = userEvent.setup();
		const {store} = setup({dob: undefined});

		await user.click(screen.getByRole("spinbutton", {name: "Month"}));
		await user.keyboard("01011990");
		await user.click(screen.getByRole("button", {name: "Continue to shipping"}));

		await waitFor(() => {
			expect(store.getState().app.stepper?.currentStep).toBe(TCheckoutStep.shippingAddress);
		});

		const saved = getCheckoutData();
		expect(saved).toHaveProperty("order.customer.dob", "1990-01-01");
		expect(saved).toHaveProperty("order.customer.addresses", []);
		expect(saved).toHaveProperty("order.services", []);
		expect(saved).not.toHaveProperty("order.tip");
		expect(saved).toHaveProperty("order.custom_attrs", {});

		const {order, total, stepper} = store.getState().app;
		expect(order).toEqual(saved?.order);
		expect(total).toEqual(saved?.total);
		expect(stepper?.filledSteps).toEqual([TCheckoutStep.contactInfo]);
	});

	it("does not save or advance the checkout when contact validation fails", async () => {
		const user = userEvent.setup();

		// Browsers accept "jane@example" in an email input, so the form's own check has to reject it.
		const {store} = setup({
			email: "jane@example",
			dob: dayjs().subtract(18, "year").format("YYYY-MM-DD"),
		});

		const initialState = store.getState();
		const savedCheckoutData = getCheckoutData();

		await user.click(screen.getByRole("button", {name: "Continue to shipping"}));

		expect(await screen.findByText("Invalid email address")).toBeInTheDocument();
		expect(await screen.findByText("You must be at least 19 years old")).toBeInTheDocument();
		expect(store.getState()).toBe(initialState);
		expect(getCheckoutData()).toEqual(savedCheckoutData);
	});
});

describe("ContactInformationForm - tax still loading", () => {
	const originalUrl = window.location.href;

	afterEach(() => {
		vi.unstubAllGlobals();
		localStorage.clear();
		window.history.replaceState(null, "", originalUrl);
	});

	it("keeps what the shopper typed when tax arrives, and lets them continue", async () => {
		const user = userEvent.setup();
		const {promise: taxReply, resolve: sendTax} = Promise.withResolvers<Response>();
		stubCheckoutApi({"/api/covaTaxes": () => taxReply});
		setCart({id: "cart-1", items: [cartItemWith()], total: {qty: 1, total: "10.00"}});
		renderCheckout(<StepRenderer />, {app: {isInited: false, cartId: "cart-1"}});

		await user.clear(await screen.findByRole("textbox", {name: "First name"}));
		await user.paste("Jane");
		sendTax(Response.json("1.00"));

		await waitFor(() => expect(screen.getByRole("button", {name: "Continue to shipping"})).toBeEnabled());
		expect(screen.getByRole("textbox", {name: "First name"})).toHaveValue("Jane");
	});
});
