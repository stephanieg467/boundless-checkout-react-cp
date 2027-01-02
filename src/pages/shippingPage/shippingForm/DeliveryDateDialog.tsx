import {useId, type ReactNode} from "react";
import {Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle} from "@mui/material";

/** Has no close handler on purpose: only Accept closes it, so the customer cannot miss the delivery date. */
export default function DeliveryDateDialog({
	open,
	children,
	onAccept,
}: {
	open: boolean;
	children: ReactNode;
	onAccept: () => void;
}) {
	const textId = useId();

	return (
		<Dialog open={open} aria-describedby={textId}>
			<DialogTitle>Delivery is closed for today</DialogTitle>
			<DialogContent>
				<DialogContentText id={textId}>{children}</DialogContentText>
			</DialogContent>
			<DialogActions>
				<Button type="button" variant="contained" color="success" onClick={onAccept}>
					Accept
				</Button>
			</DialogActions>
		</Dialog>
	);
}
