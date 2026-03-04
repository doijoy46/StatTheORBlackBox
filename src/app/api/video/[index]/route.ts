import { NextRequest, NextResponse } from "next/server";
import fs from "fs";

const VIDEOS = [
  "C:\\Users\\amogh\\Downloads\\20260303_2007_01kjvgah4aepkahzqkf8bde4nt.mp4",
  "C:\\Users\\amogh\\Downloads\\20260303_2006_01kjvg9z24fhmv1swrs1f4r6xm.mp4",
  "C:\\Users\\amogh\\Downloads\\Generated File March 03, 2026 - 8_04PM.mp4",
  "C:\\Users\\amogh\\Downloads\\Generated File March 03, 2026 - 8_01PM.mp4",
];

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ index: string }> }
) {
  const { index } = await params;
  const i = parseInt(index, 10);

  if (isNaN(i) || i < 0 || i >= VIDEOS.length) {
    return new NextResponse("Not found", { status: 404 });
  }

  const filePath = VIDEOS[i];

  if (!fs.existsSync(filePath)) {
    return new NextResponse("File not found on disk", { status: 404 });
  }

  const stat = fs.statSync(filePath);
  const fileSize = stat.size;
  const range = request.headers.get("range");

  if (range) {
    const [startStr, endStr] = range.replace(/bytes=/, "").split("-");
    const start = parseInt(startStr, 10);
    const end = endStr ? parseInt(endStr, 10) : fileSize - 1;
    const chunkSize = end - start + 1;

    const nodeStream = fs.createReadStream(filePath, { start, end });
    const webStream = new ReadableStream({
      start(controller) {
        nodeStream.on("data", (chunk) => controller.enqueue(chunk));
        nodeStream.on("end", () => controller.close());
        nodeStream.on("error", (err) => controller.error(err));
      },
      cancel() {
        nodeStream.destroy();
      },
    });

    return new NextResponse(webStream, {
      status: 206,
      headers: {
        "Content-Range": `bytes ${start}-${end}/${fileSize}`,
        "Accept-Ranges": "bytes",
        "Content-Length": String(chunkSize),
        "Content-Type": "video/mp4",
      },
    });
  }

  const nodeStream = fs.createReadStream(filePath);
  const webStream = new ReadableStream({
    start(controller) {
      nodeStream.on("data", (chunk) => controller.enqueue(chunk));
      nodeStream.on("end", () => controller.close());
      nodeStream.on("error", (err) => controller.error(err));
    },
    cancel() {
      nodeStream.destroy();
    },
  });

  return new NextResponse(webStream, {
    headers: {
      "Content-Length": String(fileSize),
      "Content-Type": "video/mp4",
      "Accept-Ranges": "bytes",
    },
  });
}
