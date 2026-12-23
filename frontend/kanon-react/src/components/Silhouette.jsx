// Серый силуэт человека, когда нет фото
export default function Silhouette({ className, color = "currentColor" }) {
  return (
    <svg className={className} viewBox="0 0 100 100" aria-hidden="true">
      <path
        fill={color}
        d="M50 10c14 0 21 9 21 23 0 5-1 9-2 12-2 9-7 15-10 18v8c3 6 23 8 30 15 3 4 5 8 5 14H6c0-6 2-10 5-14 7-7 27-9 30-15v-8c-3-3-8-9-10-18-1-3-2-7-2-12 0-14 7-23 21-23z"
      />
    </svg>
  );
}
