import { notification } from "../notification";
export async function POST(request: Request) { return notification(request, "ipn"); }
