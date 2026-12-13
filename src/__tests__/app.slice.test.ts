import appReducer, {addFilledStep} from "../redux/reducers/app";
import {TCheckoutStep} from "../types/common";

const makeAppState = (overrides: Record<string, unknown> = {}) => ({
	isInited: true,
	show: true,
	globalError: null,
	stepWarning: null,
	stepper: {
		currentStep: TCheckoutStep.contactInfo,
		steps: [
			TCheckoutStep.contactInfo,
			TCheckoutStep.shippingAddress,
			TCheckoutStep.deliveryDetails,
			TCheckoutStep.paymentMethod,
		],
		filledSteps: [],
	},
	...overrides,
} as any);

describe("app slice – addFilledStep", () => {
	it("invalidates later filled steps according to the configured step order", () => {
		const state = makeAppState({
			stepper: {
				currentStep: TCheckoutStep.deliveryDetails,
				steps: [
					TCheckoutStep.contactInfo,
					TCheckoutStep.shippingAddress,
					TCheckoutStep.deliveryDetails,
					TCheckoutStep.paymentMethod,
				],
				filledSteps: [
					TCheckoutStep.contactInfo,
					TCheckoutStep.shippingAddress,
					TCheckoutStep.deliveryDetails,
				],
			},
		});

		const next = appReducer(state, addFilledStep({step: TCheckoutStep.contactInfo}));

		expect(next.stepper?.filledSteps).toEqual([TCheckoutStep.contactInfo]);
	});
});
