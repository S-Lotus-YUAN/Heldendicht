import { parseImageCrop } from "@/lib/imageCrop";

/**
 * 依使用者設定的顯示範圍(見 lib/imageCrop.ts)顯示圖片。沒設定過範圍的
 * 圖片輸出跟一般 <img> 完全一樣;只有放大過的才多包一層裁切用的外框,
 * className(尺寸、圓角、邊框)這時會套在外框上。
 *
 * className 必須決定得出框的大小(固定尺寸、比例或 max-h),而且要用
 * object-cover 的框才有意義——本來就完整顯示的圖不需要這個元件。
 */
export function CroppedImage({
  src,
  alt = "",
  className = "",
  loading,
}: {
  src: string;
  alt?: string;
  className?: string;
  loading?: "lazy";
}) {
  const crop = parseImageCrop(src);
  const position = crop ? `${crop.x}% ${crop.y}%` : undefined;

  if (!crop || crop.zoom === 1) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- Storage 網址,無法用 next/image 白名單網域
      <img
        src={src}
        alt={alt}
        loading={loading}
        decoding="async"
        className={className}
        style={position ? { objectPosition: position } : undefined}
      />
    );
  }

  return (
    <span className={`${className} block overflow-hidden`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- Storage 網址,無法用 next/image 白名單網域 */}
      <img
        src={src}
        alt={alt}
        loading={loading}
        decoding="async"
        className="h-full max-h-[inherit] w-full object-cover"
        style={{
          objectPosition: position,
          transform: `scale(${crop.zoom})`,
          transformOrigin: position,
          clipPath: "none",
        }}
      />
    </span>
  );
}
