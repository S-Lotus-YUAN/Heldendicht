import { CroppedImage } from "@/components/CroppedImage";

/** 使用者頭貼,固定 8x8(2rem)——沒有頭貼時顯示一個灰底圓形佔位。 */
export function Avatar({ url, alt = "" }: { url: string | null; alt?: string }) {
  return url ? (
    <CroppedImage src={url} alt={alt} loading="lazy" className="h-8 w-8 shrink-0 rounded-full object-cover" />
  ) : (
    <div className="h-8 w-8 shrink-0 rounded-full bg-muted" />
  );
}
