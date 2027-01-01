import {useQuery} from "@tanstack/react-query";
import to from "await-to-js";

const isDropShipDateReply = (value: unknown): value is {date: string} =>
	typeof value === "object" && value !== null
	&& "date" in value && typeof value.date === "string"
	&& /^\d{4}-\d{2}-\d{2}$/.test(value.date);

/** Loads the earliest drop-ship day in Vancouver, as `YYYY-MM-DD`. The storefront owns the business-day and holiday rule. */
export const useDropShipDate = (enabled: boolean) => {
	const {isLoading, isError, data} = useQuery({
		queryKey: ["dropShipDate"],
		staleTime: 900000, // 15 minutes
		enabled,
		queryFn: async (): Promise<string> => {
			const [err, resp] = await to(fetch("/api/dropShipDate"));

			if (err || !resp?.ok) {
				console.error("Failed to load dropShipDate", err ?? resp?.status);
				throw new Error("Failed to load dropShipDate");
			}

			const [parseErr, reply] = await to<unknown>(resp.json());

			if (parseErr || !isDropShipDateReply(reply)) {
				console.error("Failed to parse dropShipDate response", parseErr ?? reply);
				throw new Error("Failed to parse dropShipDate response");
			}

			return reply.date;
		},
	});

	// A failed refetch keeps the old data, and an old date must not be promised.
	return {isLoading, isError, dropShipDate: isError ? undefined : data};
};
