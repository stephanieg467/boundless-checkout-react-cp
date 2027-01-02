import {makeValidateDeliveryDetailsForm} from "../pages/deliveryDetailsPage/DeliveryDetailsForm";
import type {DeliveryDay} from "../lib/deliveryTimes";

const dropShipDay: DeliveryDay = {
	date: "Wednesday, January 6, 2027",
	isToday: false,
	times: [{label: "2pm - 3pm", applyDeliveryFee: true}],
};

describe("makeValidateDeliveryDetailsForm", () => {
	const validate = makeValidateDeliveryDetailsForm(true, false, true, undefined);
	const validateWithDropShip = makeValidateDeliveryDetailsForm(true, true, true, dropShipDay);
	const validateDropShipOnly = makeValidateDeliveryDetailsForm(false, true, true, dropShipDay);

	it("does not require delivery_time for regular items", () => {
		expect(validate({delivery_time: ""})).toEqual({});
	});

	it("requires only drop_ship_delivery_time when mixed carts have drop-ship items", () => {
		const errors = validateWithDropShip({delivery_time: "", drop_ship_delivery_time: ""});
		expect(errors).toEqual({drop_ship_delivery_time: "Drop-ship delivery time is required"});
	});

	it("does not require drop_ship_delivery_time when hasDropShipItems is false", () => {
		expect(validate({delivery_time: "12:00 PM", drop_ship_delivery_time: ""})).toEqual({});
	});

	it("does not require delivery_time when hasRegularItems is false", () => {
		expect(validateDropShipOnly({delivery_time: "", drop_ship_delivery_time: ""})).toEqual({
			drop_ship_delivery_time: "Drop-ship delivery time is required",
		});
	});

	it("passes for drop-ship-only cart when drop_ship_delivery_time is offered", () => {
		expect(
			validateDropShipOnly({delivery_time: "", drop_ship_delivery_time: "2pm - 3pm"})
		).toEqual({});
	});

	it("rejects a restored drop_ship_delivery_time that is not offered or whose day is not loaded", () => {
		const required = {drop_ship_delivery_time: "Drop-ship delivery time is required"};
		const validateWithoutDay = makeValidateDeliveryDetailsForm(false, true, true, undefined);

		expect(validateDropShipOnly({delivery_time: "", drop_ship_delivery_time: "9am - 10am"})).toEqual(required);
		expect(validateWithoutDay({delivery_time: "", drop_ship_delivery_time: "2pm - 3pm"})).toEqual(required);
	});

	it("says delivery is unavailable when no drop-ship day was found", () => {
		const validateUnavailable = makeValidateDeliveryDetailsForm(false, true, true, null);

		expect(validateUnavailable({delivery_time: "", drop_ship_delivery_time: "2pm - 3pm"})).toEqual({
			drop_ship_delivery_time: "Delivery is currently unavailable. Please choose another delivery method.",
		});
	});
});
