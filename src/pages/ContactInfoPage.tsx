import React from "react";
import CheckoutLayout from "../layout/CheckoutLayout";
import ContactInformationForm from "../components/ContactInformationForm";
import {useAppSelector} from "../hooks/redux";
import Loading from "../components/Loading";

export default function ContactInfoPage() {
	const canShowForm = useAppSelector((state) => state.app.isInited || state.app.totalsPending);

	if (!canShowForm) {
		return <Loading />;
	}

	return (
		<CheckoutLayout>
			<ContactInformationForm />
		</CheckoutLayout>
	);
}