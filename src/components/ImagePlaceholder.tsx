// 图片占位符组件 - 实现骨架屏效果（支持暗色模式）
// 样式定义在 src/app/globals.css 的 .image-skeleton 中，避免每个实例重复注入 <style>
const ImagePlaceholder = ({
  aspectRatio = '',
  className = '',
}: {
  aspectRatio?: string;
  className?: string;
}) => (
  <div
    aria-hidden='true'
    className={`image-skeleton w-full rounded-lg ${aspectRatio} ${className}`.trim()}
  />
);

export { ImagePlaceholder };
