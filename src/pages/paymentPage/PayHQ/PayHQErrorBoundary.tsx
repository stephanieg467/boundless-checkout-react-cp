import {Component, type ReactNode} from "react";
import Alert from "@mui/material/Alert";

interface PayHQErrorBoundaryProps {
	children: ReactNode;
}

interface PayHQErrorBoundaryState {
	hasError: boolean;
}

export default class PayHQErrorBoundary extends Component<PayHQErrorBoundaryProps, PayHQErrorBoundaryState> {
	state: PayHQErrorBoundaryState = {hasError: false};

	static getDerivedStateFromError(): PayHQErrorBoundaryState {
		return {hasError: true};
	}

	render() {
		if (this.state.hasError) {
			return (
				<Alert severity="error" sx={{mb: 2}}>
					We couldn&apos;t load the card payment form. Please refresh the page to try again.
				</Alert>
			);
		}

		return this.props.children;
	}
}
