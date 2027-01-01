import {vi} from "vitest";
import {
	addBusinessDays,
	findDropShipDeliveryDay,
	findRegularDeliveryDay,
	type DeliveryTimeSlot,
} from "../lib/deliveryTimes";

const setVancouverSystemTime = (isoDate: string) => {
	vi.useFakeTimers();
	vi.setSystemTime(new Date(isoDate));
};

type DeliveryTimeSlotWithAsapMetadata = DeliveryTimeSlot & {
	asapDeliveryAvailable?: boolean;
};

type GeneratedDeliveryOptionWithAsapMetadata = {
	label: string;
	applyDeliveryFee: boolean;
	asapDeliveryAvailable?: boolean;
};

const labels = (day: ReturnType<typeof findRegularDeliveryDay>) => day?.times.map(({label}) => label);

const normalizeMissingAsapToFalse = (
	times: GeneratedDeliveryOptionWithAsapMetadata[] = [],
) => times.map(({label, applyDeliveryFee, asapDeliveryAvailable}) => ({
	label,
	applyDeliveryFee,
	asapDeliveryAvailable: asapDeliveryAvailable ?? false,
}));

describe("addBusinessDays", () => {

	it("adds 2 business days from a Friday (Friday + 2 = Tuesday, skipping weekend)", () => {
		// 2026-04-03 is a Friday
		const friday = new Date("2026-04-03T12:00:00Z");
		const result = addBusinessDays(friday, 2);
		const {year, month, day} = getVancouverDateTimeParts(result);
		expect(`${year}-${month}-${day}`).toBe("2026-4-7"); // Tuesday
	});

	it("adds 2 business days from a Saturday (Saturday + 2 = Wednesday, skipping Sunday)", () => {
		// 2026-04-04 is a Saturday
		const saturday = new Date("2026-04-04T12:00:00Z");
		const result = addBusinessDays(saturday, 2);
		const {year, month, day} = getVancouverDateTimeParts(result);
		expect(`${year}-${month}-${day}`).toBe("2026-4-8"); // Wednesday
	});
});

describe("findRegularDeliveryDay slot cutoff", () => {
	afterEach(() => {
		vi.useRealTimers();
	});

	it("offers a regular slot at :14 and removes it at :15 after its start", () => {
		const slots: DeliveryTimeSlot[] = [
			{days: ["Monday"], timeStart: "11:00", timeEnd: "13:00"},
		];

		setVancouverSystemTime("2025-12-08T11:14:00-08:00");

		const beforeCutoff = findRegularDeliveryDay(slots);

		expect(labels(beforeCutoff)).toEqual([
			"11am - 12pm",
			"12pm - 1pm",
		]);

		setVancouverSystemTime("2025-12-08T11:15:00-08:00");

		const atCutoff = findRegularDeliveryDay(slots);

		expect(labels(atCutoff)).toEqual(["12pm - 1pm"]);
	});

	it("applies the same slot cutoff to a stretched last slot ending at :30", () => {
		const slots: DeliveryTimeSlot[] = [
			{days: ["Monday"], timeStart: "19:00", timeEnd: "20:30"},
		];

		setVancouverSystemTime("2025-12-08T19:14:00-08:00");

		const beforeCutoff = findRegularDeliveryDay(slots);

		expect(labels(beforeCutoff)).toEqual(["7pm - 8:30pm"]);

		setVancouverSystemTime("2025-12-08T19:15:00-08:00");

		const atCutoff = findRegularDeliveryDay(slots);

		expect(atCutoff?.isToday).toBe(false);
	});
});

describe("delivery day option metadata", () => {
	afterEach(() => {
		vi.useRealTimers();
	});

	it("propagates fee and ASAP metadata from Contentful windows to generated one-hour options", () => {
		setVancouverSystemTime("2026-03-30T17:00:00Z"); // Monday 10am in Vancouver

		const slots: DeliveryTimeSlotWithAsapMetadata[] = [
			{days: ["Monday"], timeStart: "11:00", timeEnd: "13:00", applyDeliveryFee: false, asapDeliveryAvailable: true},
			{days: ["Monday"], timeStart: "14:00", timeEnd: "16:00", applyDeliveryFee: true, asapDeliveryAvailable: false},
		];

		const result = findRegularDeliveryDay(slots);

		expect(result?.times).toEqual([
			{label: "ASAP", applyDeliveryFee: false, asapDeliveryAvailable: true},
			{label: "11am - 12pm", applyDeliveryFee: false, asapDeliveryAvailable: true},
			{label: "12pm - 1pm", applyDeliveryFee: false, asapDeliveryAvailable: true},
			{label: "2pm - 3pm", applyDeliveryFee: true, asapDeliveryAvailable: false},
			{label: "3pm - 4pm", applyDeliveryFee: true, asapDeliveryAvailable: false},
		]);
	});

	it("defaults missing metadata to backward-compatible delivery option values", () => {
		setVancouverSystemTime("2026-03-30T17:00:00Z"); // Monday 10am in Vancouver

		const slots: DeliveryTimeSlot[] = [
			{days: ["Monday"], timeStart: "11:00", timeEnd: "12:00"},
		];

		const result = findRegularDeliveryDay(slots);

		expect(normalizeMissingAsapToFalse(result?.times)).toEqual([
			{label: "11am - 12pm", applyDeliveryFee: true, asapDeliveryAvailable: false},
		]);
	});

	it("propagates metadata to drop-ship options without adding ASAP", () => {
		const slots: DeliveryTimeSlotWithAsapMetadata[] = [
			{days: ["Wednesday"], timeStart: "13:00", timeEnd: "14:00", applyDeliveryFee: false, asapDeliveryAvailable: true},
		];

		expect(findDropShipDeliveryDay(slots, "2026-04-01")?.times).toEqual([
			{label: "1pm - 2pm", applyDeliveryFee: false, asapDeliveryAvailable: true},
		]);
	});
});

describe("delivery day synthetic ASAP option", () => {
	afterEach(() => {
		vi.useRealTimers();
	});

	it("prepends exactly one ASAP option using the fee from the earliest eligible currently selectable option", () => {
		setVancouverSystemTime("2026-03-30T17:00:00Z"); // Monday 10am in Vancouver

		const slots: DeliveryTimeSlotWithAsapMetadata[] = [
			{days: ["Monday"], timeStart: "11:00", timeEnd: "12:00", applyDeliveryFee: false, asapDeliveryAvailable: false},
			{days: ["Monday"], timeStart: "12:00", timeEnd: "13:00", applyDeliveryFee: true, asapDeliveryAvailable: true},
			{days: ["Monday"], timeStart: "14:00", timeEnd: "15:00", applyDeliveryFee: false, asapDeliveryAvailable: true},
		];

		const result = findRegularDeliveryDay(slots);

		expect(result?.isToday).toBe(true);
		expect(result?.times.filter(({label}) => label === "ASAP")).toHaveLength(1);
		expect(result?.times[0]).toMatchObject({label: "ASAP", applyDeliveryFee: true});
		expect(labels(result)).toEqual([
			"ASAP",
			"11am - 12pm",
			"12pm - 1pm",
			"2pm - 3pm",
		]);
	});

	it("inherits applyDeliveryFee false from the earliest eligible currently selectable option", () => {
		setVancouverSystemTime("2026-03-30T17:00:00Z"); // Monday 10am in Vancouver

		const slots: DeliveryTimeSlotWithAsapMetadata[] = [
			{days: ["Monday"], timeStart: "09:00", timeEnd: "10:00", applyDeliveryFee: true, asapDeliveryAvailable: true},
			{days: ["Monday"], timeStart: "11:00", timeEnd: "12:00", applyDeliveryFee: false, asapDeliveryAvailable: true},
			{days: ["Monday"], timeStart: "12:00", timeEnd: "13:00", applyDeliveryFee: true, asapDeliveryAvailable: true},
		];

		const result = findRegularDeliveryDay(slots);

		expect(result?.isToday).toBe(true);
		expect(result?.times[0]).toMatchObject({label: "ASAP", applyDeliveryFee: false});
		expect(labels(result)).toEqual([
			"ASAP",
			"11am - 12pm",
			"12pm - 1pm",
		]);
	});

	it("does not add ASAP when asapDeliveryAvailable is missing", () => {
		const slots = [{days: ["Monday"], timeStart: "11:00", timeEnd: "12:00", applyDeliveryFee: true}];
		setVancouverSystemTime("2026-03-30T17:00:00Z"); // Monday 10am in Vancouver

		const result = findRegularDeliveryDay(slots);

		expect(result?.isToday).toBe(true);
		expect(labels(result)).toEqual(["11am - 12pm"]);
	});

	it("does not add ASAP when delivery rolls over to next-day options", () => {
		setVancouverSystemTime("2026-03-30T17:00:00Z"); // Monday 10am in Vancouver

		const slots: DeliveryTimeSlotWithAsapMetadata[] = [
			{days: ["Monday"], timeStart: "09:00", timeEnd: "10:00", applyDeliveryFee: true, asapDeliveryAvailable: true},
			{days: ["Tuesday"], timeStart: "11:00", timeEnd: "12:00", applyDeliveryFee: true, asapDeliveryAvailable: true},
		];

		const result = findRegularDeliveryDay(slots);

		expect(result?.isToday).toBe(false);
		expect(labels(result)).toEqual(["11am - 12pm"]);
	});
});

describe("delivery day date", () => {
	const mondayToThursday = ["Monday", "Tuesday", "Wednesday", "Thursday"];

	afterEach(() => {
		vi.useRealTimers();
	});

	it("names today while it still has times", () => {
		setVancouverSystemTime("2026-07-08T20:00:00-07:00"); // Wednesday evening, already Thursday in UTC

		const result = findRegularDeliveryDay([{days: ["Wednesday"], timeStart: "20:00", timeEnd: "21:00"}]);

		expect(result).toMatchObject({isToday: true, date: "Wednesday, July 8, 2026"});
	});

	it("skips a following day that has no windows", () => {
		setVancouverSystemTime("2026-12-31T17:30:00-07:00"); // Thursday evening

		const result = findRegularDeliveryDay([
			{days: [...mondayToThursday, "Saturday"], timeStart: "15:00", timeEnd: "17:00"},
		]);

		expect(result).toMatchObject({isToday: false, date: "Saturday, January 2, 2027"});
		expect(labels(result)).toEqual(["3pm - 4pm", "4pm - 5pm"]);
	});

	it("moves past today when today has no windows at all", () => {
		setVancouverSystemTime("2027-01-01T09:00:00-07:00"); // Friday

		const result = findRegularDeliveryDay([
			{days: [...mondayToThursday, "Saturday"], timeStart: "15:00", timeEnd: "17:00"},
		]);

		expect(result).toMatchObject({isToday: false, date: "Saturday, January 2, 2027"});
	});

	it("offers the same weekday next week when it is the only delivery day", () => {
		setVancouverSystemTime("2026-12-31T17:30:00-07:00"); // Thursday evening

		const result = findRegularDeliveryDay([{days: ["Thursday"], timeStart: "15:00", timeEnd: "17:00"}]);

		expect(result).toMatchObject({isToday: false, date: "Thursday, January 7, 2027"});
	});

	it("keeps calendar days straight when the clocks change", () => {
		setVancouverSystemTime("2025-11-01T23:30:00-07:00"); // Saturday, the night the clocks go back

		const result = findRegularDeliveryDay([{days: ["Monday"], timeStart: "11:00", timeEnd: "12:00"}]);

		expect(result).toMatchObject({isToday: false, date: "Monday, November 3, 2025"});
	});

	it("returns null when no day has windows", () => {
		setVancouverSystemTime("2027-01-01T09:00:00-07:00");

		expect(findRegularDeliveryDay([])).toBeNull();
		expect(findDropShipDeliveryDay([], "2027-01-06")).toBeNull();
	});

	it("keeps the earliest drop-ship day when it has windows and otherwise moves to the next one that does", () => {
		const slots: DeliveryTimeSlot[] = [
			{days: [...mondayToThursday, "Saturday"], timeStart: "11:00", timeEnd: "12:00"},
		];

		expect(findDropShipDeliveryDay(slots, "2027-01-06")?.date).toBe("Wednesday, January 6, 2027");
		expect(findDropShipDeliveryDay(slots, "2027-01-08")?.date).toBe("Saturday, January 9, 2027");
	});
});

// Helper to extract date parts in Vancouver time for assertions
function getVancouverDateTimeParts(date: Date) {
	const formatter = new Intl.DateTimeFormat("en-CA", {
		timeZone: "America/Vancouver",
		year: "numeric",
		month: "numeric",
		day: "numeric",
	});

	const parts = formatter.formatToParts(date);
	let year = 0, month = 0, day = 0;

	for (const part of parts) {
		if (part.type === "year") year = parseInt(part.value);

		if (part.type === "month") month = parseInt(part.value);

		if (part.type === "day") day = parseInt(part.value);
	}

	return {year, month, day};
}
