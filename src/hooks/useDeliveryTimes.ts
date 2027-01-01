import {useQuery} from "@tanstack/react-query";
import to from "await-to-js";
import {useMemo} from "react";
import {findRegularDeliveryDay, type DeliveryTimeSlot} from "../lib/deliveryTimes";

/** `regularDeliveryDay` is `undefined` until the schedule loads and `null` when no day within a week has times. */
export const useDeliveryTimes = () => {
	const {
		isLoading: loadingDeliveryTimes,
		isError: errorLoadingDeliveryTimes,
		data,
	} = useQuery({
		queryKey: ["deliveryTimes"],
		staleTime: 900000, // 15 minutes
		queryFn: async (): Promise<DeliveryTimeSlot[]> => {
			const [err, resp] = await to(
				fetch("/api/deliveryTimes", {
					method: "GET",
					headers: {
						"Content-Type": "application/json",
					},
				})
			);

			if (err || !resp) {
				console.error("Failed to deliveryTimes", err);
				throw new Error("Failed to deliveryTimes");
			}

			const [parseErr, data] = await to(resp.json());

			if (parseErr) {
				console.error("Failed to parse deliveryTimes response", parseErr);
				throw new Error("Failed to parse deliveryTimes response");
			}

			return data;
		},
	});

	const regularDeliveryDay = useMemo(() => {
		if (!loadingDeliveryTimes && !errorLoadingDeliveryTimes && data) {
			return findRegularDeliveryDay(data);
		}
	}, [loadingDeliveryTimes, errorLoadingDeliveryTimes, data]);

	return {
		isLoading: loadingDeliveryTimes,
		isError: errorLoadingDeliveryTimes,
		regularDeliveryDay,
		schedule: data,
	};
};
