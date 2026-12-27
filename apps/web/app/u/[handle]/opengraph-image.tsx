import { LINK_PICTURE, personPicture } from "@/lib/server/link-picture";

export const alt = "Somebody's page on ReeF";
export const size = LINK_PICTURE;
export const contentType = "image/jpeg";
export const maxDuration = 15;

export default async function Image({ params }: { params: Promise<{ handle: string }> }) {
  return personPicture((await params).handle);
}
