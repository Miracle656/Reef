import { LINK_PICTURE, postPicture } from "@/lib/server/link-picture";

export const alt = "A post on ReeF";
export const size = LINK_PICTURE;
export const contentType = "image/jpeg";
export const maxDuration = 15;

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  return postPicture((await params).id);
}
