import { Upload, X, Loader2 } from "lucide-react";
import { useState, useRef } from "react";

interface PhotoUploadProps {
  label: string;
  description: string;
  onPhotosChange?: (urls: string[]) => void;
}

export function PhotoUpload({ label, description, onPhotosChange }: PhotoUploadProps) {
  const [files, setFiles] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = e.target.files;
    if (!selectedFiles || selectedFiles.length === 0) return;

    setUploading(true);
    setError(null);
    const formData = new FormData();
    for (let i = 0; i < selectedFiles.length; i++) {
      formData.append("photos", selectedFiles[i]);
    }

    try {
      const res = await fetch("/api/uploads", {
        method: "POST",
        body: formData,
        credentials: "include",
      });

      if (res.ok) {
        const uploads = await res.json();
        const urls = uploads.map((u: any) => u.path);
        const newFiles = [...files, ...urls];
        setFiles(newFiles);
        onPhotosChange?.(newFiles);
      } else {
        const data = await res.json().catch(() => null);
        setError(data?.message || "Upload failed. Please try a JPEG, PNG, WebP, or GIF under 10MB.");
      }
    } catch (err) {
      console.error("Upload failed:", err);
      setError("Upload failed. Please try again.");
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const removeFile = async (index: number) => {
    const url = files[index];
    const uploadId = url.split("/").pop();
    const newFiles = files.filter((_, i) => i !== index);
    setFiles(newFiles);
    onPhotosChange?.(newFiles);

    if (!uploadId) return;
    try {
      await fetch(`/api/uploads/${uploadId}`, {
        method: "DELETE",
        credentials: "include",
      });
    } catch (err) {
      console.error("Failed to delete reference image:", err);
    }
  };

  return (
    <div className="w-full">
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={handleUpload}
        data-testid="input-photo-upload"
      />
      <div className="mb-2">
        <h4 className="font-bold text-sm">{label}</h4>
        <p className="text-xs text-muted-foreground">{description}</p>
        {error && <p className="text-xs text-destructive mt-1">{error}</p>}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
        {files.map((url, i) => (
          <div key={i} className="relative aspect-square rounded-xl overflow-hidden group border border-border">
            <img src={url} alt="Character reference" className="w-full h-full object-cover" />
            <button
              onClick={() => removeFile(i)}
              className="absolute top-1 right-1 bg-black/50 text-white p-1 rounded-full opacity-0 group-hover:opacity-100 transition-opacity"
              data-testid={`button-remove-photo-${i}`}
            >
              <X size={12} />
            </button>
          </div>
        ))}

        {files.length < 5 && (
          <div
            onClick={() => inputRef.current?.click()}
            className="aspect-square rounded-xl border-2 border-dashed border-muted-foreground/20 hover:border-primary/50 hover:bg-primary/5 flex flex-col items-center justify-center cursor-pointer transition-colors"
            data-testid="button-add-photo"
          >
            {uploading ? (
              <Loader2 size={24} className="animate-spin text-primary" />
            ) : (
              <>
                <div className="w-10 h-10 rounded-full bg-secondary text-primary-foreground flex items-center justify-center mb-2">
                  <Upload size={18} />
                </div>
                <span className="text-xs font-bold text-primary">Upload reference image</span>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
