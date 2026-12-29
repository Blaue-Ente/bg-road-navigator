/** A sound note with the stressed letter marked by weight: fonts misplace accents on some letters. */
export function Said({ text }: { text: string }) {
  return text.split(/(.\u0301)/u).map((part, index) =>
    part.endsWith("\u0301") ? (
      <b key={index} className="font-extrabold underline decoration-1 underline-offset-4">
        {part[0]}
      </b>
    ) : (
      part
    )
  );
}
