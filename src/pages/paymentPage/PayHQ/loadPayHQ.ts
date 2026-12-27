// Keeps the card libraries in their own file. Import PayHQ through this function, never statically.
export const loadPayHQ = () => import("./PayHQ");
