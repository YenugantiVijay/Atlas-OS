import { Button } from "@/components/ui/Button";
export function Pager({
  page,
  count,
  onChange,
}: {
  page: number;
  count: number;
  onChange: (p: number) => void;
}) {
  return count > 25 ? (
    <div className="flex items-center gap-4 py-3 text-sm">
      <Button
        variant="outline"
        disabled={page === 0}
        onClick={() => onChange(page - 1)}
      >
        Previous
      </Button>
      <span>
        Page {page + 1} of {Math.ceil(count / 25)}
      </span>
      <Button
        variant="outline"
        disabled={(page + 1) * 25 >= count}
        onClick={() => onChange(page + 1)}
      >
        Next
      </Button>
    </div>
  ) : null;
}
