import {screen} from "@testing-library/react";
import {vi} from "vitest";
import {setLocalStorageCheckoutData} from "../hooks/checkoutData";
import PaymentPage from "../pages/PaymentPage";
import ShippingPage from "../pages/ShippingPage";
import {TCheckoutStep} from "../types/common";
import {
	cartItemWith,
	orderWith,
	pickupService,
	stepperWith,
	totalWith,
} from "./checkoutPageTestUtils";
import {renderCheckout, stubCheckoutApi} from "./checkoutTestHarness";

const workshopItem = cartItemWith({product: {ClassificationName: "Workshops"}});

const flowerItem = cartItemWith({product: {ClassificationName: "Flower"}});

describe("checkout ticket policy regressions", () => {
	beforeEach(() => {
		vi.useFakeTimers({toFake: ["Date"], now: new Date("2026-07-08T15:00:00Z")});
		stubCheckoutApi({
			"/api/covaCustomer": () => Response.json({}),
			"/api/covaCpn": () => Response.json([]),
			"/api/deliveryTimes": () => Response.json([]),
		});
	});

	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
		localStorage.clear();
	});

	it("does not offer pay-in-store for workshop ticket carts", async () => {
		const order = orderWith({services: [pickupService()]});
		const total = totalWith();
		setLocalStorageCheckoutData({order, total});

		renderCheckout(<PaymentPage />, {
			app: {
				order,
				total,
				items: [workshopItem],
				stepper: stepperWith({currentStep: TCheckoutStep.paymentMethod}),
			},
		});

		expect(await screen.findByRole("radio", {name: "Credit Card"})).toBeInTheDocument();
		expect(screen.queryByRole("radio", {name: "Pay in store"})).not.toBeInTheDocument();
	});

	it("restricts workshop ticket carts to self pickup delivery", async () => {
		renderCheckout(<ShippingPage />, {
			app: {
				order: orderWith(),
				items: [workshopItem],
				stepper: stepperWith({currentStep: TCheckoutStep.shippingAddress}),
			},
		});

		const deliveryOptions = await screen.findAllByRole("radio");
		expect(deliveryOptions).toHaveLength(1);
		expect(deliveryOptions[0]).toHaveAccessibleName("In Store Pick Up");
	});

	it("continues to offer all delivery options for non-ticket carts", async () => {
		renderCheckout(<ShippingPage />, {
			app: {
				order: orderWith(),
				items: [flowerItem],
				stepper: stepperWith({currentStep: TCheckoutStep.shippingAddress}),
			},
		});

		const deliveryOptions = await screen.findAllByRole("radio");
		expect(deliveryOptions).toHaveLength(3);
		expect(deliveryOptions[0]).toHaveAccessibleName("In Store Pick Up");
		expect(deliveryOptions[1]).toHaveAccessibleName(/^Deliver order to your address/);
		expect(deliveryOptions[2]).toHaveAccessibleName(/^Ship order to your address via Canada Post/);
	});
});
