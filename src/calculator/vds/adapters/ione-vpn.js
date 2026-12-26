import { createIoneAdapter } from "./ione.js";

// ione-vpn: one product of a static plan, os / name / account are filled by the adapter
export const ioneVpn = createIoneAdapter({ vpn: true });
