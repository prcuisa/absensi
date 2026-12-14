import { redirect } from "next/navigation";

/** Attendance now lives on the home screen; kept so old links and installed shortcuts still work. */
export default function AttendancePage() {
  redirect("/app");
}
