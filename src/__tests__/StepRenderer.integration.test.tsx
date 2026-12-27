import {cleanup, screen, waitFor} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {afterEach, beforeAll, beforeEach, expect, it, vi} from "vitest";
import StepRenderer from "../StepRenderer";
import {getCheckoutData, setLocalStorageCheckoutData} from "../hooks/checkoutData";
import {setCart} from "../hooks/getCartOrRetrieve";
import {loadPayHQ} from "../pages/paymentPage/PayHQ/loadPayHQ";
import {TCheckoutStep} from "../types/common";
import {cartItemWith, orderWith, pickupService, stepperWith} from "./checkoutPageTestUtils";
import {renderCheckout, stubCheckoutApi} from "./checkoutTestHarness";

const originalUrl = window.location.href;

const originalTitle = document.title;

const currentUrl = () => {
	const {pathname, search, hash} = window.location;

	return `${pathname}${search}${hash}`;
};

// The first import of the card form can outlast Testing Library's one-second wait.
beforeAll(() => loadPayHQ());

beforeEach(() => {
	stubCheckoutApi({
		"/api/covaTaxes": () => Response.json("1.00"),
		"/api/deliveryTimes": () => Response.json([]),
		"/api/covaCpn": () => Response.json([]),
		"/api/covaCustomer": () => Response.json({}),
	});
	setCart({id: "cart-1", items: [cartItemWith()], total: {qty: 1, total: "10.00"}});
});

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
	localStorage.clear();
	window.history.replaceState(null, "", originalUrl);
	document.title = originalTitle;
});

it("moves a restored session's URL to its current step on load, keeping the coupon query and hash", async () => {
	setLocalStorageCheckoutData({order: orderWith({services: [pickupService()]}), total: undefined});
	window.history.replaceState(null, "", "/checkout?coupon=save#summary");

	renderCheckout(<StepRenderer />, {
		app: {
			isInited: false,
			cartId: "cart-1",
			stepper: stepperWith({
				currentStep: TCheckoutStep.paymentMethod,
				filledSteps: [TCheckoutStep.contactInfo, TCheckoutStep.shippingAddress],
			}),
		},
	});

	await screen.findByRole("heading", {name: "Payment details"});
	expect(currentUrl()).toBe("/checkout/payment?coupon=save#summary");
});

it("keeps the restored shipping warning, coupon query and hash through redirects until payment, initializing once", async () => {
	const user = userEvent.setup();
	const onCheckoutInited = vi.fn();
	setLocalStorageCheckoutData({order: orderWith({services: []}), total: undefined});
	window.history.replaceState(null, "", "/checkout/payment?coupon=save#summary");

	renderCheckout(<StepRenderer />, {
		app: {
			isInited: false,
			cartId: "cart-1",
			stepper: stepperWith({
				currentStep: TCheckoutStep.paymentMethod,
				filledSteps: [TCheckoutStep.contactInfo],
			}),
		},
		config: {onCheckoutInited},
	});

	await screen.findByRole("heading", {name: "Delivery method"});
	expect(screen.getByRole("alert")).toHaveTextContent("Please complete your delivery method before continuing.");
	expect(currentUrl()).toBe("/checkout/shipping?coupon=save#summary");
	expect(onCheckoutInited).toHaveBeenCalledTimes(1);

	await user.click(screen.getByRole("button", {name: /Contact Info/}));
	await screen.findByRole("heading", {name: "Contact information"});
	await user.click(screen.getByRole("button", {name: /Payment method/}));

	await screen.findByRole("heading", {name: "Delivery method"});
	expect(screen.getByRole("alert")).toHaveTextContent("Please complete your delivery method before continuing.");
	expect(currentUrl()).toBe("/checkout/shipping?coupon=save#summary");
	expect(onCheckoutInited).toHaveBeenCalledTimes(1);

	await user.click(screen.getByRole("button", {name: "Continue to payment"}));

	await screen.findByRole("heading", {name: "Payment details"});
	expect(currentUrl()).toBe("/checkout/payment?coupon=save#summary");
});

it("shows the contact form without letting the shopper continue while tax is still loading", async () => {
	const {promise: taxReply} = Promise.withResolvers<Response>();
	stubCheckoutApi({"/api/covaTaxes": () => taxReply});

	renderCheckout(<StepRenderer />, {app: {isInited: false, cartId: "cart-1"}});

	expect(await screen.findByRole("heading", {name: "Contact information"})).toBeInTheDocument();
	expect(screen.getByRole("heading", {name: /^Subtotal:\s*\$10\.00$/})).toBeInTheDocument();
	expect(screen.getByRole("heading", {name: /^Tax:\s*Calculating…$/})).toBeInTheDocument();
	expect(screen.getByRole("heading", {name: /^Total:\s*Calculating…$/})).toBeInTheDocument();
	expect(screen.getByRole("button", {name: "Continue to shipping"})).toBeDisabled();
	expect(screen.getByRole("button", {name: /Delivery method/})).toBeDisabled();
});

it("ignores tax that arrives after the shopper has left checkout", async () => {
	const {promise: taxReply, resolve: sendTax} = Promise.withResolvers<Response>();
	const onCheckoutInited = vi.fn();
	stubCheckoutApi({"/api/covaTaxes": () => taxReply});

	const {store, unmount} = renderCheckout(<StepRenderer />, {
		app: {isInited: false, cartId: "cart-1"},
		config: {onCheckoutInited},
	});

	await screen.findByRole("heading", {name: "Contact information"});
	unmount();

	const lateTax = Response.json("1.00");
	sendTax(lateTax);
	await waitFor(() => expect(lateTax.bodyUsed).toBe(true));
	// Lets checkout finish handling the reply it has just read.
	await new Promise((resolve) => setTimeout(resolve));

	expect(getCheckoutData()).toBeNull();
	expect(onCheckoutInited).not.toHaveBeenCalled();
	expect(store.getState().app.isInited).toBe(false);
});
