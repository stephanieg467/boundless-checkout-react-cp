export interface DeliveryTimeSlot {
	days: string[];
	timeStart: string;
	timeEnd: string;
	applyDeliveryFee?: boolean;
	asapDeliveryAvailable?: boolean;
}

export interface DeliveryTimeOption {
	label: string;
	applyDeliveryFee: boolean;
	asapDeliveryAvailable?: boolean;
}

export const ASAP_DELIVERY_LABEL = "ASAP";

const SLOT_CUTOFF_MINUTES = 15;

// Helper functions for dynamic delivery times

type TimeWindow = {
	start: number; // Hour in 24h format (e.g., 11 for 11am, 13 for 1pm)
	end: number; // Hour in 24h format, can be fractional (e.g., 20.5 for 8:30pm)
	applyDeliveryFee: boolean;
	asapDeliveryAvailable: boolean;
};

const parseTimeStringToNumber = (timeStr: string): number => {
	const [hoursStr, minutesStr] = timeStr.split(":");
	const hours = parseInt(hoursStr, 10);
	const minutes = parseInt(minutesStr, 10);

	return hours + minutes / 60;
};

const getSchedule = (
	weekdayName: string,
	deliveryTimesData: DeliveryTimeSlot[],
): TimeWindow[] => {
	return deliveryTimesData
		? deliveryTimesData
			.filter((slot) => slot.days.includes(weekdayName))
			.map((slot) => ({
				start: parseTimeStringToNumber(slot.timeStart),
				end: parseTimeStringToNumber(slot.timeEnd),
				applyDeliveryFee: slot.applyDeliveryFee ?? true,
				asapDeliveryAvailable: slot.asapDeliveryAvailable ?? false,
			}))
			.sort((a, b) => a.start - b.start)
		: [];
};

export const getVancouverDateTime = (baseDate: Date = new Date()) => {
	const options: Intl.DateTimeFormatOptions = {
		timeZone: "America/Vancouver",
		hour: "numeric", // Get hour in numeric format (e.g., "14")
		minute: "numeric", // Get minute in numeric format (e.g., "30")
		weekday: "long", // Get the full name of the weekday (e.g., "Monday")
		year: "numeric",
		month: "numeric",
		day: "numeric",
		hour12: false, // Use 24-hour format for the hour
	};

	const formatter = new Intl.DateTimeFormat("en-CA", options);
	const parts = formatter.formatToParts(baseDate);

	let hourVancouver = 0;
	let minuteVancouver = 0;
	let weekdayName = "";
	let year = 0;
	let month = 0;
	let day = 0;

	for (const part of parts) {
		switch (part.type) {
			case "hour": {
				// The hour might be '24' for midnight in some locales with hourCycle h24, map to 0.
				// For hourCycle h23 (default for en-CA numeric), it's 0-23.
				const hr = parseInt(part.value);
				hourVancouver = hr === 24 ? 0 : hr;
				break;
			}

			case "minute":
				minuteVancouver = parseInt(part.value);
				break;
			case "weekday":
				weekdayName = part.value;
				break;
			case "year":
				year = parseInt(part.value);
				break;
			case "month":
				month = parseInt(part.value);
				break;
			case "day":
				day = parseInt(part.value);
				break;
		}
	}

	const dayMap: {[key: string]: number} = {
		Sunday: 0,
		Monday: 1,
		Tuesday: 2,
		Wednesday: 3,
		Thursday: 4,
		Friday: 5,
		Saturday: 6,
	};

	const dayOfWeek = dayMap[weekdayName];

	return {
		dayOfWeek,
		hourVancouver,
		minuteVancouver,
		year,
		month,
		day,
		weekdayName,
	};
};

export const addBusinessDays = (date: Date, n: number): Date => {
	let count = 0;
	const current = new Date(date);

	// If starting on a weekend, advance to the next business day first
	while (true) {
		const {dayOfWeek} = getVancouverDateTime(current);

		if (dayOfWeek !== 0 && dayOfWeek !== 6) break;
		current.setDate(current.getDate() + 1);
	}

	while (count < n) {
		current.setDate(current.getDate() + 1);
		const {dayOfWeek} = getVancouverDateTime(current);

		if (dayOfWeek !== 0 && dayOfWeek !== 6) {
			count++;
		}
	}

	return current;
};

const formatTime = (time: number): string => {
	const hour = Math.floor(time);
	const minutes = Math.round((time - hour) * 60);
	const period = hour >= 12 ? "pm" : "am";
	const displayHour = hour > 12 ? hour - 12 : hour === 0 ? 12 : hour;
	const minutesStr = minutes > 0 ? `:${minutes}` : "";

	return `${displayHour}${minutesStr}${period}`;
};

// Returns date string "YYYY-MM-DD"
const getDateString = (year: number, month: number, day: number) => {
	return `${year}-${month}-${day}`;
};

export type DeliveryTimesBase = {times: DeliveryTimeOption[]; isNextDay: boolean};

export type DeliveryTimesWithDropShip = DeliveryTimesBase & {
	dropShipTimes: {times: DeliveryTimeOption[]; date: string};
};

const withAsapDeliveryOption = (
	times: DeliveryTimeOption[],
	isNextDay: boolean,
): DeliveryTimeOption[] => {
	if (isNextDay) return times;

	if (times.some((option) => option.label === ASAP_DELIVERY_LABEL)) {
		return times;
	}

	const asapSourceOption = times.find(
		(option) => option.asapDeliveryAvailable === true,
	);

	if (!asapSourceOption) return times;

	return [
		{
			label: ASAP_DELIVERY_LABEL,
			applyDeliveryFee: asapSourceOption.applyDeliveryFee,
			asapDeliveryAvailable: true,
		},
		...times,
	];
};

export function getDynamicDeliveryTimes(
	deliveryTimesData: DeliveryTimeSlot[],
	returnBothDays?: boolean,
): DeliveryTimesBase | DeliveryTimesWithDropShip {
	const now = new Date();
	const {hourVancouver, minuteVancouver} = getVancouverDateTime(now);
	const currentTime = hourVancouver + minuteVancouver / 60;

	let deliveryTimes = calculateSlotsForDate(now, deliveryTimesData, currentTime);
	const isNextDay = deliveryTimes.length === 0;

	if (isNextDay) {
		const tomorrow = new Date(now);
		tomorrow.setDate(tomorrow.getDate() + 1);
		deliveryTimes = calculateSlotsForDate(tomorrow, deliveryTimesData, -1);
	}

	const base: DeliveryTimesBase = {
		times: withAsapDeliveryOption(deliveryTimes, isNextDay),
		isNextDay,
	};

	if (!returnBothDays) {
		return base;
	}

	const dropShipDate = addBusinessDays(now, 2);
	const dropShipSlots = calculateSlotsForDate(dropShipDate, deliveryTimesData, -1);

	const dropShipDateLabel = new Intl.DateTimeFormat("en-CA", {
		timeZone: "America/Vancouver",
		weekday: "short",
		month: "short",
		day: "numeric",
	}).format(dropShipDate);

	return {
		...base,
		dropShipTimes: {times: dropShipSlots, date: dropShipDateLabel},
	};
}

export type DeliveryDay = {date: string; isToday: boolean; times: DeliveryTimeOption[]};

const SEARCH_DAYS_AHEAD = 7;

// 20:00 UTC is around midday in Vancouver all year, so stepping by UTC days never skips or repeats a Vancouver day.
const toVancouverMidday = (calendarDay: string): Date => new Date(`${calendarDay}T20:00:00Z`);

const longDateFormat = new Intl.DateTimeFormat("en-US", {
	timeZone: "America/Vancouver",
	weekday: "long",
	month: "long",
	day: "numeric",
	year: "numeric",
});

/** Formats a `YYYY-MM-DD` calendar day the way orders and emails show it, such as `Saturday, January 2, 2027`. */
export const formatDeliveryDate = (calendarDay: string): string =>
	longDateFormat.format(toVancouverMidday(calendarDay));

const findLaterDeliveryDay = (
	deliveryTimesData: DeliveryTimeSlot[],
	startDay: Date,
	firstDayAhead: number,
): DeliveryDay | null => {
	for (let daysAhead = firstDayAhead; daysAhead <= SEARCH_DAYS_AHEAD; daysAhead++) {
		const day = new Date(startDay);
		day.setUTCDate(day.getUTCDate() + daysAhead);
		const times = calculateSlotsForDate(day, deliveryTimesData, -1);

		if (times.length > 0) {
			return {date: longDateFormat.format(day), isToday: false, times};
		}
	}

	return null;
};

/** Returns today if it still has times, otherwise the next day within a week that does; `null` means none was found. */
export function findRegularDeliveryDay(deliveryTimesData: DeliveryTimeSlot[]): DeliveryDay | null {
	const {year, month, day, hourVancouver, minuteVancouver} = getVancouverDateTime();
	const today = new Date(Date.UTC(year, month - 1, day, 20));
	const times = calculateSlotsForDate(today, deliveryTimesData, hourVancouver + minuteVancouver / 60);

	if (times.length > 0) {
		return {
			date: longDateFormat.format(today),
			isToday: true,
			times: withAsapDeliveryOption(times, false),
		};
	}

	return findLaterDeliveryDay(deliveryTimesData, today, 1);
}

/**
 * Returns the first day with times from `earliestDate` (`YYYY-MM-DD`) to a week after it; `null` means none was found.
 */
export function findDropShipDeliveryDay(
	deliveryTimesData: DeliveryTimeSlot[],
	earliestDate: string,
): DeliveryDay | null {
	return findLaterDeliveryDay(deliveryTimesData, toVancouverMidday(earliestDate), 0);
}

const calculateSlotsForDate = (
	date: Date,
	deliveryTimesData: DeliveryTimeSlot[],
	currentTime: number,
): DeliveryTimeOption[] => {
	const {year, month, day, weekdayName} = getVancouverDateTime(date);
	const dateString = getDateString(year, month, day);

	// Transform deliveryTimesData to today's schedule
	const regularSchedule = getSchedule(weekdayName, deliveryTimesData);

	// Exception Dates for 2026
	const exceptionSchedules: {[key: string]: TimeWindow[]} = {
		"2026-1-22": [
			{start: 11, end: 13, applyDeliveryFee: true, asapDeliveryAvailable: false},
			{start: 15, end: 16, applyDeliveryFee: true, asapDeliveryAvailable: false},
		],
		"2026-1-24": [
			{start: 13, end: 17, applyDeliveryFee: true, asapDeliveryAvailable: false},
			{start: 20, end: 21, applyDeliveryFee: true, asapDeliveryAvailable: false},
		],
		"2026-1-26": [
			{start: 11, end: 13, applyDeliveryFee: true, asapDeliveryAvailable: false},
			{start: 15, end: 17, applyDeliveryFee: true, asapDeliveryAvailable: false},
		],
		"2026-1-27": [
			{start: 11, end: 13, applyDeliveryFee: true, asapDeliveryAvailable: false},
			{start: 15, end: 16, applyDeliveryFee: true, asapDeliveryAvailable: false},
			{start: 19, end: 20.5, applyDeliveryFee: true, asapDeliveryAvailable: false},
		],
	};

	// Determine applicable schedule
	let schedule = regularSchedule;

	if (exceptionSchedules[dateString]) {
		schedule = exceptionSchedules[dateString];
	}

	const deliveryTimes: DeliveryTimeOption[] = [];

	// 1. Generate 1-hour windows
	schedule.forEach((window) => {
		// We iterate from the start hour up to the end hour
		// We can fit a 1-hour slot if (start + 1) <= end
		let slotStart = window.start;

		while (slotStart + 1 <= window.end) {
			if (slotStart + SLOT_CUTOFF_MINUTES / 60 > currentTime) {
				let slotEnd = slotStart + 1;

				// Lengthen the last delivery window by up to 30 min if it matches window.end
				if (slotEnd < window.end && window.end - slotEnd <= 0.51) {
					slotEnd = window.end;
				}

				const startStr = formatTime(slotStart);
				const endStr = formatTime(slotEnd);
				deliveryTimes.push({
					label: `${startStr} - ${endStr}`,
					applyDeliveryFee: window.applyDeliveryFee,
					asapDeliveryAvailable: window.asapDeliveryAvailable,
				});
			}

			slotStart += 1;
		}
	});

	return deliveryTimes;
};

export const getNextTwoBusinessDaysFormatted = (): string => {
	const date = addBusinessDays(new Date(), 2);
	const month = date.toLocaleString("en-US", {month: "long", timeZone: "America/Vancouver"});

	const day = parseInt(
		date.toLocaleString("en-US", {day: "numeric", timeZone: "America/Vancouver"}),
		10
	);

	const suffix =
		day % 10 === 1 && day !== 11
			? "st"
			: day % 10 === 2 && day !== 12
				? "nd"
				: day % 10 === 3 && day !== 13
					? "rd"
					: "th";

	return `${month} ${day}${suffix}`;
};
