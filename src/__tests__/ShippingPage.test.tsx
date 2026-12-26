import {vi} from "vitest";
import {getCheckoutStepWarning} from "../lib/checkoutGuards";
import ShippingPage from "../pages/ShippingPage";
import {TCheckoutStep} from "../types/common";
import {orderWith, stepperWith} from "./checkoutPageTestUtils";
import {renderCheckout} from "./checkoutTestHarness";

describe("ShippingPage prerequisite guard", () => {
	beforeEach(() => {
		vi.useFakeTimers({toFake: ["Date"], now: new Date("2026-07-08T15:00:00Z")});
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it("redirects to contactInfo and shows the contact warning when contact is incomplete", () => {
		const {store} = renderCheckout(<ShippingPage />, {
			app: {
				items: [],
				order: orderWith({customer: undefined}),
				stepper: stepperWith({
					currentStep: TCheckoutStep.shippingAddress,
					filledSteps: [TCheckoutStep.contactInfo],
				}),
			},
		});

		const {stepper, stepWarning} = store.getState().app;
		expect(stepper?.currentStep).toBe(TCheckoutStep.contactInfo);
		expect(stepWarning).toEqual(getCheckoutStepWarning(TCheckoutStep.contactInfo));
	});
});
