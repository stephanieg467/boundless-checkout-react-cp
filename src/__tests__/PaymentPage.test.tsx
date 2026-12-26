import {screen} from "@testing-library/react";
import {vi} from "vitest";
import {setLocalStorageCheckoutData} from "../hooks/checkoutData";
import {getCheckoutStepWarning} from "../lib/checkoutGuards";
import PaymentPage from "../pages/PaymentPage";
import {TCheckoutStep} from "../types/common";
import {
	completeCustomer,
	orderWith,
	pickupService,
	stepperWith,
	totalWith,
} from "./checkoutPageTestUtils";
import {renderCheckout, stubCheckoutApi} from "./checkoutTestHarness";

describe("PaymentPage prerequisite guard", () => {
	afterEach(() => {
		vi.unstubAllGlobals();
		localStorage.clear();
	});

	it("keeps missing checkout data redirected to contactInfo even when Redux state would fail shipping", () => {
		const {store} = renderCheckout(<PaymentPage />, {
			app: {
				order: orderWith({customer: completeCustomer(), services: []}),
				stepper: stepperWith({
					currentStep: TCheckoutStep.paymentMethod,
					filledSteps: [TCheckoutStep.contactInfo],
				}),
			},
		});

		const {stepper, stepWarning} = store.getState().app;
		expect(stepper?.currentStep).toBe(TCheckoutStep.contactInfo);
		expect(stepWarning).toEqual(getCheckoutStepWarning(TCheckoutStep.contactInfo));
	});

	it("allows pickup service with complete contact and no address", async () => {
		const order = orderWith({
			customer: completeCustomer({addresses: []}),
			services: [pickupService()],
		});

		const total = totalWith();
		stubCheckoutApi({
			"/api/covaCustomer": () => Response.json({}),
			"/api/covaCpn": () => Response.json([]),
		});
		setLocalStorageCheckoutData({order, total});

		const {store} = renderCheckout(<PaymentPage />, {
			app: {
				order,
				total,
				stepper: stepperWith({
					currentStep: TCheckoutStep.paymentMethod,
					filledSteps: [TCheckoutStep.contactInfo, TCheckoutStep.shippingAddress],
				}),
			},
		});

		expect(await screen.findByRole("radio", {name: "Credit Card"})).toBeInTheDocument();
		const {stepper, stepWarning} = store.getState().app;
		expect(stepper?.currentStep).toBe(TCheckoutStep.paymentMethod);
		expect(stepWarning).toBeNull();
	});
});
