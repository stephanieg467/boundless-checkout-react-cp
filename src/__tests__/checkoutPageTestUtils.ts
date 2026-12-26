import {
	DELIVERY_ID,
	DELIVERY_INFO,
	SELF_PICKUP_ID,
	SELF_PICKUP_INFO,
	SHIPPING_DELIVERY_ID,
	SHIPPING_DELIVERY_INFO,
} from "../constants";
import type {CleanedCovaProduct, CovaCartItem} from "../types/cart";
import {TCheckoutStep, type ICheckoutStepper} from "../types/common";
import {
	TPublishingStatus,
	type ICustomCustomer,
	type IOrderService,
	type IOrderWithCustmAttr,
	type ITotal,
} from "../types/Order";
import {TAddressType, type IAddress} from "../types/shippingForm";

export const completeCustomer = (overrides: Partial<ICustomCustomer> = {}): ICustomCustomer => ({
	id: "customer-1",
	email: "jane@example.com",
	created_at: "2026-01-01T00:00:00.000Z",
	first_name: "Jane",
	last_name: "Doe",
	phone: "2505551234",
	custom_attrs: null,
	addresses: [],
	dob: "1990-01-01",
	...overrides,
});

export const completeShippingAddress = (overrides: Partial<IAddress> = {}): IAddress => ({
	id: "address-1",
	type: TAddressType.shipping,
	is_default: true,
	first_name: "Jane",
	last_name: "Doe",
	company: null,
	address_line_1: "123 Main St",
	address_line_2: null,
	city: "Penticton",
	state: "BC",
	zip: "V2A 1A1",
	country_id: 0,
	created_at: "2026-01-01T00:00:00.000Z",
	vwCountry: null,
	...overrides,
});

export const orderWith = (overrides: Partial<IOrderWithCustmAttr> = {}): IOrderWithCustmAttr => ({
	id: "order-1",
	status_id: null,
	payment_method_id: null,
	service_total_price: null,
	payment_mark_up: null,
	total_price: null,
	discount_for_order: null,
	tax_amount: null,
	publishing_status: TPublishingStatus.published,
	created_at: "2026-01-01T00:00:00.000Z",
	customer: completeCustomer(),
	services: [],
	tax_calculations: null,
	custom_attrs: {},
	paid_at: null,
	...overrides,
});

export const totalWith = (overrides: Partial<ITotal> = {}): ITotal => ({
	price: "10.00",
	itemsSubTotal: {price: "10.00", qty: 1},
	discount: "0",
	tax: {totalTaxAmount: "0", itemsWithTax: [], shipping: {}},
	servicesSubTotal: {price: "0.00", qty: 0},
	...overrides,
});

export const cartItemWith = (
	{product, ...overrides}: Partial<Omit<CovaCartItem, "product">> & {product?: Partial<CleanedCovaProduct>} = {},
): CovaCartItem => ({
	product: {
		ProductId: "product-1",
		Slug: "test-flower",
		ClassificationId: 1,
		ClassificationName: "Flower",
		Name: "Test flower",
		ShortDescription: "",
		LongDescription: "",
		HeroShotUri: "",
		ProductSpecifications: [],
		Assets: [],
		Availability: [],
		Prices: [productPrice(10)],
		UpdatedDateUtc: "2026-01-01T00:00:00.000Z",
		...product,
	},
	qty: 1,
	total: "10.00",
	...overrides,
});

export const productPrice = (price: number): CleanedCovaProduct["Prices"][number] => ({
	LocationId: 1,
	FromEntityId: 1,
	ProductId: "product-1",
	TierId: null,
	TierName: null,
	TierQuantity: null,
	GroupId: null,
	GroupName: null,
	ShelfId: null,
	ShelfName: null,
	Price: price,
	AtTierPrice: null,
	SalePrices: [],
	UpdatedDateUtc: "2026-01-01T00:00:00.000Z",
});

export const stepperWith = ({
	currentStep = TCheckoutStep.paymentMethod,
	steps = [
		TCheckoutStep.contactInfo,
		TCheckoutStep.shippingAddress,
		TCheckoutStep.paymentMethod,
	],
	filledSteps = [],
}: Partial<ICheckoutStepper> = {}): ICheckoutStepper => ({
	currentStep,
	steps,
	filledSteps,
});

export const pickupService = (overrides: Partial<IOrderService> = {}): IOrderService => ({
	order_service_id: "service-1",
	service_id: SELF_PICKUP_ID,
	qty: 1,
	total_price: "0.00",
	item_price_id: "",
	is_delivery: false,
	serviceDelivery: {
		delivery_id: SELF_PICKUP_ID,
		title: "Self Pickup",
		text_info: null,
		data: null,
		delivery: SELF_PICKUP_INFO,
	},
	...overrides,
});

export const deliveryService = (overrides: Partial<IOrderService> = {}): IOrderService => ({
	order_service_id: "service-1",
	service_id: DELIVERY_ID,
	qty: 1,
	total_price: "6.00",
	item_price_id: "",
	is_delivery: true,
	serviceDelivery: {
		delivery_id: DELIVERY_ID,
		title: "Delivery",
		text_info: null,
		data: null,
		delivery: DELIVERY_INFO,
	},
	...overrides,
});

export const shippingService = (overrides: Partial<IOrderService> = {}): IOrderService => ({
	order_service_id: "service-1",
	service_id: SHIPPING_DELIVERY_ID,
	qty: 1,
	total_price: "6.00",
	item_price_id: "",
	is_delivery: true,
	serviceDelivery: {
		delivery_id: SHIPPING_DELIVERY_ID,
		title: "Shipping",
		text_info: null,
		data: null,
		delivery: SHIPPING_DELIVERY_INFO,
	},
	...overrides,
});
