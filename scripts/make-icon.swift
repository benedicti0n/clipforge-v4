import AppKit
import Foundation

// Usage: swift scripts/make-icon.swift <source.png> <out.png> <size>
// Draws the source into a macOS-style rounded square with a transparent
// outside so the app icon does not look like a raw white photo tile.

guard CommandLine.arguments.count >= 4 else {
  fputs("usage: make-icon.swift <source.png> <out.png> <size>\n", stderr)
  exit(2)
}

let sourcePath = CommandLine.arguments[1]
let outputPath = CommandLine.arguments[2]
let size = Int(CommandLine.arguments[3]) ?? 1024

guard let image = NSImage(contentsOfFile: sourcePath) else {
  fputs("could not read \(sourcePath)\n", stderr)
  exit(1)
}

guard let rep = NSBitmapImageRep(
  bitmapDataPlanes: nil,
  pixelsWide: size,
  pixelsHigh: size,
  bitsPerSample: 8,
  samplesPerPixel: 4,
  hasAlpha: true,
  isPlanar: false,
  colorSpaceName: .deviceRGB,
  bytesPerRow: 0,
  bitsPerPixel: 0
) else {
  fputs("could not create bitmap\n", stderr)
  exit(1)
}

NSGraphicsContext.saveGraphicsState()
NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)

let rect = NSRect(x: 0, y: 0, width: size, height: size)
let radius = CGFloat(size) * 0.2237
let clip = NSBezierPath(roundedRect: rect, xRadius: radius, yRadius: radius)
clip.addClip()
image.draw(in: rect, from: .zero, operation: .copy, fraction: 1)

NSGraphicsContext.restoreGraphicsState()

guard let data = rep.representation(using: .png, properties: [:]) else {
  fputs("could not encode png\n", stderr)
  exit(1)
}

try data.write(to: URL(fileURLWithPath: outputPath))
print("wrote \(outputPath) (\(size)x\(size))")
