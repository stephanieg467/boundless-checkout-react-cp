import React from "react";
import {afterEach, expect, it, vi} from "vitest";
import {cleanup, render, screen} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {configureStore} from "@reduxjs/toolkit";
import {QueryClient, QueryClientProvider} from "@tanstack/react-query";
import {Provider} from "react-redux";
import StepRenderer from "../StepRenderer";
import {CheckoutConfigProvider} from "../contexts/CheckoutConfigContext";
import appReducer from "../redux/reducers/app";
import xhrReducer from "../redux/reducers/xhr";
import {TCheckoutStep} from "../types/common";
import {completeCustomer, stepperWith} from "./checkoutPageTestUtils";

const originalUrl = window.location.href;

const originalTitle = document.title;

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
	localStorage.clear();
	window.history.replaceState(null, "", originalUrl);
	document.title = originalTitle;
});

it("keeps the restored shipping warning after redirected page mounts without initializing again", async () => {
	const user = userEvent.setup();
	const queryClient = new QueryClient({defaultOptions: {queries: {retry: false}}});
	vi.stubGlobal("fetch", vi.fn<typeof fetch>(async (input) => {
		switch (input) {
			case "/api/covaTaxes":
				return Response.json("1.00");
			case "/api/deliveryTimes":
			case "/api/covaCpn":
				return Response.json([]);
			case "/api/covaCustomer":
				return Response.json({});
			default:
				throw new Error(`Unexpected request: ${input}`);
		}
	}));
	localStorage.setItem("cc_cart", JSON.stringify({
		id: "cart-1",
		items: [{
			qty: 1,
			total: "10.00",
			product: {
				ProductId: "product-1",
				Name: "Test flower",
				ClassificationName: "Flower",
				ProductSpecifications: [],
				Prices: [{Price: 10}],
			},
		}],
		total: {qty: 1, total: "10.00"},
	}));
	localStorage.setItem("cc_checkout_data", JSON.stringify({
		order: {customer: completeCustomer(), services: []},
	}));
	window.history.replaceState(null, "", "/checkout/payment");

	const store = configureStore({
		reducer: {app: appReducer, xhr: xhrReducer},
		preloadedState: {
			app: {
				isInited: false,
				show: true,
				globalError: null,
				stepWarning: null,
				cartId: "cart-1",
				stepper: stepperWith({
					currentStep: TCheckoutStep.paymentMethod,
					filledSteps: [TCheckoutStep.contactInfo],
				}),
			},
		},
	});

	const onCheckoutInited = vi.fn();
	render(
		<QueryClientProvider client={queryClient}>
			<CheckoutConfigProvider config={{
				onHide: vi.fn(),
				onThankYouPage: vi.fn(),
				payfirmaInfo: {token: "test", endpoint: "test", environment: "sandbox"},
				onCheckoutInited,
			}}>
				<Provider store={store}>
					<StepRenderer />
				</Provider>
			</CheckoutConfigProvider>
		</QueryClientProvider>
	);

	await screen.findByRole("heading", {name: "Delivery method"});
	expect(screen.getByRole("alert")).toHaveTextContent("Please complete your delivery method before continuing.");
	expect(window.location.pathname).toBe("/checkout/shipping");
	expect(onCheckoutInited).toHaveBeenCalledTimes(1);

	await user.click(screen.getByRole("button", {name: /Contact Info/}));
	await screen.findByRole("heading", {name: "Contact information"});
	await user.click(screen.getByRole("button", {name: /Payment method/}));

	await screen.findByRole("heading", {name: "Delivery method"});
	expect(screen.getByRole("alert")).toHaveTextContent("Please complete your delivery method before continuing.");
	expect(window.location.pathname).toBe("/checkout/shipping");
	expect(onCheckoutInited).toHaveBeenCalledTimes(1);
});
