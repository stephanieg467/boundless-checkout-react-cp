import type {ReactNode} from "react";
import {configureStore} from "@reduxjs/toolkit";
import {QueryClient, QueryClientProvider} from "@tanstack/react-query";
import {render} from "@testing-library/react";
import {Provider} from "react-redux";
import {vi} from "vitest";
import {CheckoutConfigProvider, type ICheckoutConfig} from "../contexts/CheckoutConfigContext";
import appReducer, {type IAppState} from "../redux/reducers/app";
import xhrReducer from "../redux/reducers/xhr";

type CheckoutEndpoint =
	| "/api/covaCpn"
	| "/api/covaCustomer"
	| "/api/covaTaxes"
	| "/api/deliveryQuote"
	| "/api/deliveryTimes"
	| "/api/dropShipDate"
	| "/api/payfirmaSale";

export type CheckoutApiHandler = (requestBody: string) => Response | Promise<Response>;

export const createCheckoutStore = (app: Partial<IAppState> = {}) => configureStore({
	reducer: {app: appReducer, xhr: xhrReducer},
	middleware: (getDefaultMiddleware) => getDefaultMiddleware({
		serializableCheck: {
			ignoredActionPaths: ["payload.promise"],
			ignoredPaths: ["xhr.promises"],
		},
	}),
	preloadedState: {
		app: {
			isInited: true,
			totalsPending: false,
			show: true,
			globalError: null,
			stepWarning: null,
			...app,
		},
	},
});

export const renderCheckout = (
	ui: ReactNode,
	{app, config}: {app?: Partial<IAppState>; config?: Partial<ICheckoutConfig>} = {},
) => {
	const store = createCheckoutStore(app);
	const queryClient = new QueryClient({defaultOptions: {queries: {retry: false}}});

	const checkoutConfig: ICheckoutConfig = {
		onHide: vi.fn(),
		onThankYouPage: vi.fn(),
		payfirmaInfo: {token: "test", endpoint: "test", environment: "sandbox"},
		...config,
	};

	return {
		store,
		...render(
			<QueryClientProvider client={queryClient}>
				<CheckoutConfigProvider config={checkoutConfig}>
					<Provider store={store}>{ui}</Provider>
				</CheckoutConfigProvider>
			</QueryClientProvider>,
		),
	};
};

export const stubCheckoutApi = (
	handlers: Partial<Record<CheckoutEndpoint, CheckoutApiHandler>>,
) => {
	const handlersByUrl = new Map(Object.entries(handlers));

	const fetchStub: typeof fetch = async (input, init) => {
		const handler = handlersByUrl.get(String(input));

		if (!handler) throw new Error(`Unexpected request: ${input}`);

		return handler(String(init?.body ?? ""));
	};

	vi.stubGlobal("fetch", fetchStub);
};
