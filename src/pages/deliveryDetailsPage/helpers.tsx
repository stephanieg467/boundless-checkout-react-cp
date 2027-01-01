import {Box, Typography, TextField} from "@mui/material";
import {fieldAttrs} from "../../lib/formUtils";
import {CovaCartItem} from "../../types/cart";
import {FormikProps, FormikValues} from "formik";
import type {DeliveryDay, DeliveryTimeOption} from "../../lib/deliveryTimes";

export const DELIVERY_UNAVAILABLE_TEXT =
	"Delivery is currently unavailable. Please choose another delivery method.";

/**
 * Returns why `time` cannot be submitted, or `undefined` when it is offered on `deliveryDay`.
 * A field error hides the helper text, so the error itself has to say that delivery is unavailable.
 */
export const getDeliveryTimeError = (
	time: string | undefined,
	deliveryDay: DeliveryDay | null | undefined,
	requiredText: string,
): string | undefined => {
	if (deliveryDay === null) return DELIVERY_UNAVAILABLE_TEXT;

	return deliveryDay?.times.some(({label}) => label === time) ? undefined : requiredText;
};

export const getDeliveryTimeOptionText = (
	option: DeliveryTimeOption,
	quoteFee?: string,
): string =>
	option.applyDeliveryFee === false
		? `${option.label} — Free delivery`
		: quoteFee !== undefined
			? `${option.label} — $${quoteFee} delivery fee`
			: option.label;

export const renderDeliveryTimeOptions = (
	times: DeliveryTimeOption[] | undefined,
	isLoading: boolean,
	hasError: boolean,
	quoteFee?: string,
) => (
	<>
		<option value=""></option>
		{isLoading ? (
			<option disabled value="">
				{"Loading delivery times..."}
			</option>
		) : !hasError && times ? (
			times.map((option) => (
				<option key={option.label} value={option.label}>
					{getDeliveryTimeOptionText(option, quoteFee)}
				</option>
			))
		) : (
			<option disabled>
				{
					"Error loading delivery times. Please contact info@cannabis-cottage.ca."
				}
			</option>
		)}
	</>
);

export function DeliveryTimeSelector<TFormValues extends FormikValues>({
	items,
	field,
	helperText,
	children,
	formikProps,
	showDeliveryFor = false
}: {
	items?: CovaCartItem[];
	field: string;
	helperText: string;
	children: React.ReactNode;
	formikProps: FormikProps<TFormValues>;
	showDeliveryFor?: boolean;
}) {
	const styles = {
		"& .MuiFormHelperText-root": {
			fontSize: "1rem",
			fontWeight: "bold",
		},
	};

	return (
		<Box sx={{mb: 2}}>
			{items && showDeliveryFor && (
				<>
					<Typography variant="subtitle1" sx={{mb: 1, fontWeight: "bold"}}>
						{"Delivery for:"}
					</Typography>
					<ul>
						{items.map((item, i) => {
							return <li key={i}>{item.product.Name}</li>;
						})}
					</ul>
				</>
			)}
			<TextField
				required={true}
				label="Delivery time"
				variant={"outlined"}
				fullWidth
				select
				slotProps={{select: {native: true}}}
				helperText={helperText}
				sx={styles}
				{...fieldAttrs(field, formikProps)}
			>
				{children}
			</TextField>
		</Box>
	);
}
