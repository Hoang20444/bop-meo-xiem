import { RoomExperience } from "@/components/RoomExperience";

export default async function RoomPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  return <RoomExperience roomCode={code} />;
}
