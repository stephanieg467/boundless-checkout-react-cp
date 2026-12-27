import {screen} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import CheckoutProgress from "../components/CheckoutProgress";
import {getCheckoutStepWarning} from "../lib/checkoutGuards";
import {TCheckoutStep} from "../types/common";
import {completeCustomer, orderWith, stepperWith} from "./checkoutPageTestUtils";
import {renderCheckout} from "./checkoutTestHarness";

describe("CheckoutProgress", () => {
	it("routes payment clicks back to shippingAddress with a warning when shipping is incomplete", async () => {
		const user = userEvent.setup();

		const {store} = renderCheckout(<CheckoutProgress />, {
			app: {
				items: [],
				order: orderWith({customer: completeCustomer(), services: []}),
				stepper: stepperWith({
					currentStep: TCheckoutStep.shippingAddress,
					filledSteps: [TCheckoutStep.contactInfo, TCheckoutStep.shippingAddress],
				}),
			},
		});

		await user.click(screen.getByRole("button", {name: /Payment method/}));

		const {stepper, stepWarning} = store.getState().app;
		expect(stepper?.currentStep).toBe(TCheckoutStep.shippingAddress);
		expect(stepWarning).toEqual(getCheckoutStepWarning(TCheckoutStep.shippingAddress));
	});
});
