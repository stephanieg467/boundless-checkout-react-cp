import {vi} from "vitest";
import {getCheckoutStepWarning} from "../lib/checkoutGuards";
import DeliveryDetailsPage from "../pages/DeliveryDetailsPage";
import {TCheckoutStep} from "../types/common";
import {completeCustomer, orderWith, stepperWith} from "./checkoutPageTestUtils";
import {renderCheckout, stubCheckoutApi} from "./checkoutTestHarness";

describe("DeliveryDetailsPage prerequisite guard", () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it("redirects to shippingAddress and shows the shipping warning when contact is complete but shipping is incomplete", () => {
		stubCheckoutApi({"/api/deliveryTimes": () => Response.json([])});

		const {store} = renderCheckout(<DeliveryDetailsPage />, {
			app: {
				order: orderWith({customer: completeCustomer(), services: []}),
				stepper: stepperWith({
					currentStep: TCheckoutStep.deliveryDetails,
					steps: [
						TCheckoutStep.contactInfo,
						TCheckoutStep.shippingAddress,
						TCheckoutStep.deliveryDetails,
						TCheckoutStep.paymentMethod,
					],
					filledSteps: [TCheckoutStep.contactInfo],
				}),
			},
		});

		const {stepper, stepWarning} = store.getState().app;
		expect(stepper?.currentStep).toBe(TCheckoutStep.shippingAddress);
		expect(stepWarning).toEqual(getCheckoutStepWarning(TCheckoutStep.shippingAddress));
	});
});
