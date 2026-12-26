import {cleanup, screen} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {afterEach, expect, it, vi} from "vitest";
import StepRenderer from "../StepRenderer";
import {setLocalStorageCheckoutData} from "../hooks/checkoutData";
import {setCart} from "../hooks/getCartOrRetrieve";
import {TCheckoutStep} from "../types/common";
import {cartItemWith, orderWith, stepperWith} from "./checkoutPageTestUtils";
import {renderCheckout, stubCheckoutApi} from "./checkoutTestHarness";

const originalUrl = window.location.href;

const originalTitle = document.title;

const currentUrl = () => {
	const {pathname, search, hash} = window.location;

	return `${pathname}${search}${hash}`;
};

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
	localStorage.clear();
	window.history.replaceState(null, "", originalUrl);
	document.title = originalTitle;
});

it("keeps the restored shipping warning, coupon query and hash through redirects until payment, initializing once", async () => {
	const user = userEvent.setup();
	const onCheckoutInited = vi.fn();
	stubCheckoutApi({
		"/api/covaTaxes": () => Response.json("1.00"),
		"/api/deliveryTimes": () => Response.json([]),
		"/api/covaCpn": () => Response.json([]),
		"/api/covaCustomer": () => Response.json({}),
	});
	setCart({id: "cart-1", items: [cartItemWith()], total: {qty: 1, total: "10.00"}});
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
