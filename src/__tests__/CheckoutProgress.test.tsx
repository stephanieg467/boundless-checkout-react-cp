import {vi} from "vitest";
import React from "react";
import {render, screen, fireEvent} from "@testing-library/react";

// ── mocks ──────────────────────────────────────────────────────────────
const mockDispatch = vi.fn();

let mockState: any = {};

vi.mock("../hooks/redux", () => ({
	useAppSelector: (selector: any) => selector(mockState),
	useAppDispatch: () => mockDispatch,
}));

vi.mock("react-i18next", () => ({
	useTranslation: () => ({t: (key: string) => key}),
}));

import {getCheckoutStepWarning} from "../lib/checkoutGuards";
import {setCurrentStep, setStepWarning} from "../redux/reducers/app";
import CheckoutProgress from "../components/CheckoutProgress";
import {TCheckoutStep} from "../types/common";

const completeCustomer = (overrides: Record<string, unknown> = {}) => ({
	id: "customer-1",
	email: "jane@example.com",
	created_at: "2026-01-01T00:00:00.000Z",
	first_name: "Jane",
	last_name: "Doe",
	phone: "2505551234",
	custom_attrs: {},
	addresses: [],
	dob: "1990-01-01",
	...overrides,
});

const orderWith = (overrides: Record<string, unknown> = {}) => ({
	id: "order-1",
	status_id: null,
	payment_method_id: null,
	service_total_price: null,
	payment_mark_up: null,
	total_price: null,
	discount_for_order: null,
	tax_amount: null,
	publishing_status: "published",
	created_at: "2026-01-01T00:00:00.000Z",
	customer: completeCustomer(),
	services: [],
	tax_calculations: null,
	custom_attrs: {},
	paid_at: null,
	...overrides,
});

const renderWithStepper = (
	currentStep: TCheckoutStep,
	steps: TCheckoutStep[],
	filledSteps: TCheckoutStep[] = [],
	order: Record<string, unknown> = orderWith(),
) => {
	mockState = {
		app: {
			stepper: {currentStep, steps, filledSteps},
			order,
			items: [],
			stepWarning: null,
		},
	};

	return render(<CheckoutProgress />);
};

const clickStep = (stepIndex: number) => {
	const buttons = screen.getAllByRole("button");
	fireEvent.click(buttons[stepIndex]);
};

describe("CheckoutProgress", () => {
	beforeEach(() => mockDispatch.mockClear());

	it("routes payment clicks back to shippingAddress with a warning when shipping is incomplete", () => {
		renderWithStepper(
			TCheckoutStep.shippingAddress,
			[
				TCheckoutStep.contactInfo,
				TCheckoutStep.shippingAddress,
				TCheckoutStep.paymentMethod,
			],
			[TCheckoutStep.contactInfo, TCheckoutStep.shippingAddress],
			orderWith({customer: completeCustomer(), services: []}),
		);

		clickStep(2);

		expect(mockDispatch).toHaveBeenCalledWith(
			setCurrentStep(TCheckoutStep.shippingAddress),
		);
		expect(mockDispatch).toHaveBeenCalledWith(
			setStepWarning(getCheckoutStepWarning(TCheckoutStep.shippingAddress)),
		);
		expect(mockDispatch).not.toHaveBeenCalledWith(
			setCurrentStep(TCheckoutStep.paymentMethod),
		);
	});
});
