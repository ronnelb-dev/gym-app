import CoreGraphics
import Foundation
import ImageIO
import UniformTypeIdentifiers

let output = URL(fileURLWithPath: FileManager.default.currentDirectoryPath)
  .appendingPathComponent("assets/images")

func color(_ red: CGFloat, _ green: CGFloat, _ blue: CGFloat, _ alpha: CGFloat = 1) -> CGColor {
  CGColor(red: red, green: green, blue: blue, alpha: alpha)
}

let charcoal = color(12 / 255, 16 / 255, 16 / 255)
let lime = color(197 / 255, 243 / 255, 107 / 255)
let offWhite = color(243 / 255, 246 / 255, 242 / 255)

func save(_ image: CGImage, as name: String) throws {
  let destinationURL = output.appendingPathComponent(name) as CFURL
  guard let destination = CGImageDestinationCreateWithURL(destinationURL, UTType.png.identifier as CFString, 1, nil) else {
    throw NSError(domain: "KinetrekAssets", code: 1, userInfo: [NSLocalizedDescriptionKey: "Could not create \(name)"])
  }
  CGImageDestinationAddImage(destination, image, nil)
  guard CGImageDestinationFinalize(destination) else {
    throw NSError(domain: "KinetrekAssets", code: 2, userInfo: [NSLocalizedDescriptionKey: "Could not write \(name)"])
  }
}

func fillRoundedRect(_ context: CGContext, x: CGFloat, y: CGFloat, width: CGFloat, height: CGFloat, radius: CGFloat, color: CGColor) {
  let path = CGPath(roundedRect: CGRect(x: x, y: y, width: width, height: height), cornerWidth: radius, cornerHeight: radius, transform: nil)
  context.addPath(path)
  context.setFillColor(color)
  context.fillPath()
}

func drawDumbbell(_ context: CGContext, size: CGFloat, monochrome: Bool = false) {
  context.saveGState()
  context.scaleBy(x: size / 1024, y: size / 1024)

  let plateColor = monochrome ? color(1, 1, 1) : offWhite
  let handleColor = monochrome ? color(1, 1, 1) : lime

  fillRoundedRect(context, x: 256, y: 488, width: 512, height: 48, radius: 24, color: handleColor)
  fillRoundedRect(context, x: 208, y: 340, width: 76, height: 344, radius: 28, color: plateColor)
  fillRoundedRect(context, x: 286, y: 384, width: 58, height: 256, radius: 22, color: plateColor)
  fillRoundedRect(context, x: 680, y: 384, width: 58, height: 256, radius: 22, color: plateColor)
  fillRoundedRect(context, x: 740, y: 340, width: 76, height: 344, radius: 28, color: plateColor)

  context.restoreGState()
}

func makeContext(size: Int, background: CGColor?) -> CGContext {
  let context = CGContext(
    data: nil,
    width: size,
    height: size,
    bitsPerComponent: 8,
    bytesPerRow: size * 4,
    space: CGColorSpaceCreateDeviceRGB(),
    bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
  )!
  context.setShouldAntialias(true)
  context.interpolationQuality = .high
  if let background {
    context.setFillColor(background)
    context.fill(CGRect(x: 0, y: 0, width: size, height: size))
  }
  return context
}

func renderIcon(size: Int, background: CGColor?) -> CGImage {
  let context = makeContext(size: size, background: background)
  drawDumbbell(context, size: CGFloat(size))
  return context.makeImage()!
}

do {
  try save(renderIcon(size: 1024, background: charcoal), as: "kinetrek-icon.png")
  try save(renderIcon(size: 1024, background: nil), as: "kinetrek-splash-icon.png")
  try save(renderIcon(size: 1024, background: nil), as: "kinetrek-foreground.png")
  try save(renderIcon(size: 1024, background: charcoal), as: "kinetrek-background.png")

  let monochromeContext = makeContext(size: 432, background: nil)
  drawDumbbell(monochromeContext, size: 432, monochrome: true)
  try save(monochromeContext.makeImage()!, as: "kinetrek-monochrome.png")

  try save(renderIcon(size: 48, background: charcoal), as: "kinetrek-favicon.png")
} catch {
  fputs("\(error)\n", stderr)
  exit(1)
}
