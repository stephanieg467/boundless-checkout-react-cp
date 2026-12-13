import {vi} from "vitest";
import React from "react";
import {render, waitFor} from "@testing-library/react";
import {TCheckoutStep} from "../types/common";

// ── mocks ──────────────────────────────────────────────────────────────
vi.mock("../hooks/initCheckout", () => ({default: () => ({isInited: true})}));

vi.mock("../pages/ContactInfoPage", () => ({default: () => <div data-testid="contact-info-page" />}));

vi.mock("../pages/ShippingPage", () => ({default: () => <div data-testid="shipping-page" />}));

vi.mock("../pages/DeliveryDetailsPage", () => ({default: () => <div data-testid="delivery-details-page" />}));

vi.mock("../pages/PaymentPage", () => ({default: () => <div data-testid="payment-page" />}));

vi.mock("../components/Loading", () => ({default: () => <div data-testid="loading" />}));

// Controllable Redux state
let mockState: any = {};

vi.mock("../hooks/redux", () => ({
	useAppSelector: (selector: any) => selector(mockState),
}));

import StepRenderer from "../StepRenderer";

// ── helpers ─────────────────────────────────────────────────────────────
import {CheckoutConfigProvider} from "../contexts/CheckoutConfigContext";

const mockOnHide = vi.fn();

const mockOnThankYouPage = vi.fn();

const renderWithStep = (currentStep: TCheckoutStep | null, globalError: string | null = null) => {
	mockState = {
		app: {
			isInited: true,
			globalError,
			stepper: currentStep
				? {currentStep, steps: [currentStep], filledSteps: []}
				: null,
		},
	};

	return render(
		<CheckoutConfigProvider config={{onHide: mockOnHide, onThankYouPage: mockOnThankYouPage, payfirmaInfo: {token: "mock", environment: "sandbox", endpoint: "mock"}}}>
			<StepRenderer />
		</CheckoutConfigProvider>
	);
};

describe("StepRenderer", () => {
	beforeEach(() => {
		window.history.replaceState(null, "", "/checkout");
		vi.restoreAllMocks();
	});

	it("updates the URL for the current step while keeping the coupon query and hash", async () => {
		window.history.replaceState(null, "", "/checkout?coupon=save#summary");

		renderWithStep(TCheckoutStep.paymentMethod);

		await waitFor(() => {
			expect(window.location.pathname).toBe("/checkout/payment");
		});
		expect(window.location.search).toBe("?coupon=save");
		expect(window.location.hash).toBe("#summary");
	});
});
