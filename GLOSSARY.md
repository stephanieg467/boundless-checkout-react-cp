# Domain Model

## Core Concepts

- **CheckoutConfig**: Static configuration values bound at checkout initialization. These values (such as `logo`, and callbacks like `onHide`, `onThankYouPage`, `onCheckoutInited`) determine how the checkout component visually integrates with the host application and handles exit scenarios, but they do not change over the life of a single checkout session.
- **CheckoutSession**: The serializable domain state of an ongoing checkout, such as items in the cart, current step, and running totals. Represented by the Redux `app` slice.
- **CartId**: An identifier for the current cart, acting as domain state required to initialize and persist a `CheckoutSession`.
- **PaymentOutcome**: The result of a payment attempt that mutates a `CheckoutSession`. For credit-card checkout, a successful Payfirma approval records `paid_at` while intentionally leaving `custom_attrs.checkoutCompleted` unset until the customer completes the order.

## Delivery

- **Delivery Window**: A span of time on given weekdays, set by the store, during which deliveries go out.
- **Delivery Slot**: A one-hour portion of a **Delivery Window** that a customer chooses for their delivery; the last slot in a window may stretch to the window's end. _Avoid_: time slot.
- **Slot Cutoff**: How many minutes after a **Delivery Slot** starts it stops being offered to customers.
