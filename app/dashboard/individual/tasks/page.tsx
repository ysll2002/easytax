import { redirect } from 'next/navigation';

// The Tax Tasks list now lives on the Self Assessment page (Upcoming / Done),
// so this page only sends old links and bookmarks there.
export default function TasksPage() {
  redirect('/dashboard/individual');
}
