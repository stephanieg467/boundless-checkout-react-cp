import {vi} from "vitest";
import React from "react";
import {render, screen, waitFor} from "@testing-library/react";
import {getCheckoutStepWarning} from "../lib/checkoutGuards";
import {setCurrentStep, setStepWarning} from "../redux/reducers/app";
import {TCheckoutStep} from "../types/common";
import {
	completeCustomer,
	orderWith,
	pickupService,
	stepperWith,
} from "./checkoutPageTestUtils";

const mockDispatch = vi.fn();

let mockState: any = {};

let mockCheckoutData: any = {};

vi.mock("../hooks/redux", () => ({
	useAppSelector: (selector: any) => selector(mockState),
	useAppDispatch: () => mockDispatch,
}));

vi.mock("../hooks/checkoutData", () => ({
	getCheckoutData: () => mockCheckoutData,
}));

vi.mock("../layout/CheckoutLayout", () => ({
	default: ({children}: {children: React.ReactNode}) => (
		<div data-testid="checkout-layout">{children}</div>
	),
}));

vi.mock("../components/Loading", () => ({default: () => <div data-testid="loading" />}));

vi.mock("../pages/paymentPage/PaymentMethodForm", () => ({
	default: ({paymentPage}: any) => (
		<div data-testid="payment-method-form">
			{paymentPage.paymentMethods.map((method: any) => method.title).join(", ")}
		</div>
	),
}));

vi.mock("../lib/products", () => ({useCartHasTickets: () => false}));

vi.mock("react-i18next", () => ({
	useTranslation: () => ({t: (key: string) => key}),
}));

import PaymentPage from "../pages/PaymentPage";

const checkoutSteps = [
	TCheckoutStep.contactInfo,
	TCheckoutStep.shippingAddress,
	TCheckoutStep.paymentMethod,
];

type PaymentPageAppState = {
	order: ReturnType<typeof orderWith>;
	stepper: ReturnType<typeof stepperWith>;
	stepWarning: null;
};

const renderPaymentPage = (
	appState: PaymentPageAppState,
	checkoutData: {order: PaymentPageAppState["order"]} | null = {order: appState.order},
) => {
	mockState = {app: {isInited: true, ...appState}};
	mockCheckoutData = checkoutData;

	return render(<PaymentPage />);
};

describe("PaymentPage prerequisite guard", () => {
	beforeEach(() => {
		mockDispatch.mockClear();
		mockCheckoutData = {};
	});

	it("keeps missing checkout data redirected to contactInfo even when Redux state would fail shipping", async () => {
		renderPaymentPage(
			{
				order: orderWith({customer: completeCustomer(), services: []}),
				stepper: stepperWith({
					currentStep: TCheckoutStep.paymentMethod,
					steps: checkoutSteps,
					filledSteps: [TCheckoutStep.contactInfo],
				}),
				stepWarning: null,
			},
			null,
		);

		await waitFor(() => {
			expect(mockDispatch).toHaveBeenCalledWith(
				setCurrentStep(TCheckoutStep.contactInfo),
			);
		});
		expect(mockDispatch).toHaveBeenCalledWith(
			setStepWarning(getCheckoutStepWarning(TCheckoutStep.contactInfo)),
		);
		expect(mockDispatch).not.toHaveBeenCalledWith(
			setCurrentStep(TCheckoutStep.shippingAddress),
		);
		expect(mockDispatch).not.toHaveBeenCalledWith(
			setStepWarning(getCheckoutStepWarning(TCheckoutStep.shippingAddress)),
		);
	});

	it("allows pickup service with complete contact and no address", async () => {
		renderPaymentPage({
			order: orderWith({
				customer: completeCustomer({addresses: []}),
				services: [pickupService()],
			}),
			stepper: stepperWith({
				currentStep: TCheckoutStep.paymentMethod,
				steps: checkoutSteps,
				filledSteps: [TCheckoutStep.contactInfo, TCheckoutStep.shippingAddress],
			}),
			stepWarning: null,
		});

		expect(await screen.findByTestId("payment-method-form")).toBeInTheDocument();
		expect(mockDispatch).not.toHaveBeenCalledWith(
			setCurrentStep(TCheckoutStep.contactInfo),
		);
		expect(mockDispatch).not.toHaveBeenCalledWith(
			setCurrentStep(TCheckoutStep.shippingAddress),
		);
		expect(mockDispatch).not.toHaveBeenCalledWith(
			setStepWarning(getCheckoutStepWarning(TCheckoutStep.contactInfo)),
		);
		expect(mockDispatch).not.toHaveBeenCalledWith(
			setStepWarning(getCheckoutStepWarning(TCheckoutStep.shippingAddress)),
		);
	});
});
