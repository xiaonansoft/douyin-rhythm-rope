import Foundation
import AppKit
import CoreGraphics

let proj = "/Users/yanwenqing/Downloads/douyin-rhythm-rope"
let facesDir = "\(proj)/tools/raw_backup/faces_v6"
let outSpritesDir = "\(proj)/assets/sprites"
let outPreview = "\(proj)/docs/preview_v2/22_face_row_v6.png"
let outZoomPreview = "\(proj)/docs/preview_v2/22b_face_zoom_v6.png"
let outAnchorsJson = "\(proj)/assets/sprites/hero_face_anchors_v6.json"
let ffmpegBin = FileManager.default.fileExists(atPath: NSHomeDirectory() + "/.local/bin/ffmpeg")
    ? NSHomeDirectory() + "/.local/bin/ffmpeg"
    : "/usr/bin/env"

let exprs = ["joy", "focus", "laugh", "nervous"]
let heroes: [(id: String, hL: [Double], hR: [Double])] = [
    ("girl",  [177, 271], [332, 271]),
    ("boy",   [162, 261], [338, 260]),
    ("panda", [176, 238], [336, 238]),
    ("duck",  [186, 270], [325, 270]),
]

func loadRGBA(_ path: String, targetW: Int? = nil, targetH: Int? = nil) -> ([UInt8], Int, Int) {
    guard let img = NSImage(contentsOfFile: path),
          let cg = img.cgImage(forProposedRect: nil, context: nil, hints: nil) else {
        fatalError("Cannot load image: \(path)")
    }
    let w = targetW ?? cg.width
    let h = targetH ?? cg.height
    var buf = [UInt8](repeating: 0, count: w * h * 4)
    let cs = CGColorSpaceCreateDeviceRGB()
    let ctx = CGContext(data: &buf, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4,
                        space: cs, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
    ctx.interpolationQuality = .high
    ctx.draw(cg, in: CGRect(x: 0, y: 0, width: w, height: h))
    return (buf, w, h)
}

func cropCell0(_ basePath: String) -> [UInt8] {
    guard let img = NSImage(contentsOfFile: basePath),
          let cg = img.cgImage(forProposedRect: nil, context: nil, hints: nil),
          let c0 = cg.cropping(to: CGRect(x: 0, y: 0, width: 512, height: 512)) else {
        fatalError("Cannot crop cell0: \(basePath)")
    }
    let w = 512, h = 512
    var buf = [UInt8](repeating: 0, count: w * h * 4)
    let cs = CGColorSpaceCreateDeviceRGB()
    let ctx = CGContext(data: &buf, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4,
                        space: cs, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
    ctx.draw(c0, in: CGRect(x: 0, y: 0, width: w, height: h))
    return buf
}

func unpremultiply(_ buf: inout [UInt8], w: Int, h: Int) {
    for i in 0..<(w * h) {
        let idx = i * 4
        let a = buf[idx + 3]
        if a > 0 && a < 255 {
            let af = Double(a) / 255.0
            buf[idx + 0] = UInt8(clamping: Int((Double(buf[idx + 0]) / af).rounded()))
            buf[idx + 1] = UInt8(clamping: Int((Double(buf[idx + 1]) / af).rounded()))
            buf[idx + 2] = UInt8(clamping: Int((Double(buf[idx + 2]) / af).rounded()))
        }
    }
}

func premultiply(_ buf: inout [UInt8], w: Int, h: Int) {
    for i in 0..<(w * h) {
        let idx = i * 4
        let af = Double(buf[idx + 3]) / 255.0
        buf[idx + 0] = UInt8(clamping: Int((Double(buf[idx + 0]) * af).rounded()))
        buf[idx + 1] = UInt8(clamping: Int((Double(buf[idx + 1]) * af).rounded()))
        buf[idx + 2] = UInt8(clamping: Int((Double(buf[idx + 2]) * af).rounded()))
    }
}

func chromaKey(_ rawIn: [UInt8], w: Int, h: Int) -> [UInt8] {
    var buf = rawIn
    unpremultiply(&buf, w: w, h: h)
    for i in 0..<(w * h) {
        let idx = i * 4
        let r = Double(buf[idx + 0])
        let g = Double(buf[idx + 1])
        let b = Double(buf[idx + 2])
        let origA = Double(buf[idx + 3]) / 255.0
        let maxRB = max(r, b)
        let greenness = g - maxRB
        let t = max(0.0, min(1.0, (greenness - 40.0) / 70.0))
        let a = (1.0 - t) * origA
        let newG = min(g, maxRB + 6.0)
        buf[idx + 1] = UInt8(clamping: Int(newG.rounded()))
        buf[idx + 3] = UInt8(clamping: Int((a * 255.0).rounded()))
    }
    premultiply(&buf, w: w, h: h)
    return buf
}

struct BBox {
    let minX: Int
    let maxX: Int
    let minY: Int
    let maxY: Int
    let cx: Double
    var height: Int { return max(1, maxY - minY + 1) }
}

func alphaBBox(_ buf: [UInt8], w: Int, h: Int) -> BBox {
    var minX = w, maxX = 0, minY = h, maxY = 0
    var sumX = 0.0, cnt = 0.0
    for y in 0..<h {
        for x in 0..<w {
            let a = buf[(y * w + x) * 4 + 3]
            if a > 128 {
                if x < minX { minX = x }
                if x > maxX { maxX = x }
                if y < minY { minY = y }
                if y > maxY { maxY = y }
                sumX += Double(x)
                cnt += 1.0
            }
        }
    }
    let cx = cnt > 0 ? sumX / cnt : Double(w) * 0.5
    return BBox(minX: minX, maxX: maxX, minY: minY, maxY: maxY, cx: cx)
}

func makeCGImage(_ buf: [UInt8], w: Int, h: Int) -> CGImage {
    var copy = buf
    let cs = CGColorSpaceCreateDeviceRGB()
    let ctx = CGContext(data: &copy, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4,
                        space: cs, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
    return ctx.makeImage()!
}

func alignCell(_ keyed: [UInt8], refBox: BBox, refAnchorL: [Double], refAnchorR: [Double]) -> (buf: [UInt8], iou: Double, hL: [Int], hR: [Int], scale: Double, dx: Double, dy: Double) {
    let w = 512, h = 512
    let srcBox = alphaBBox(keyed, w: w, h: h)
    let hRatio = Double(refBox.height) / Double(srcBox.height)
    let scale = abs(hRatio - 1.0) > 0.02 ? hRatio : 1.0

    // Align bottom (maxY in top-down coords) and horizontal centroid (cx)
    // In CoreGraphics bottom-up coords, footY = h - 1 - maxY
    let srcFootBottomY = Double(h - 1 - srcBox.maxY)
    let refFootBottomY = Double(h - 1 - refBox.maxY)

    var out = [UInt8](repeating: 0, count: w * h * 4)
    let cs = CGColorSpaceCreateDeviceRGB()
    let ctx = CGContext(data: &out, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4,
                        space: cs, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
    ctx.interpolationQuality = .high
    ctx.clear(CGRect(x: 0, y: 0, width: w, height: h))
    let cg = makeCGImage(keyed, w: w, h: h)

    // Transform around (srcBox.cx, srcFootBottomY) -> (refBox.cx, refFootBottomY)
    let dx = refBox.cx - srcBox.cx
    let dyTopDown = Double(refBox.maxY - srcBox.maxY)
    ctx.translateBy(x: refBox.cx, y: refFootBottomY)
    ctx.scaleBy(x: scale, y: scale)
    ctx.translateBy(x: -srcBox.cx, y: -srcFootBottomY)
    ctx.draw(cg, in: CGRect(x: 0, y: 0, width: w, height: h))

    // Note: cell 0 anchor is in reference frame; if we shifted the face to match cell 0,
    // the hand positions stay aligned to cell 0! Record tiny residual shift relative to bbox center.
    let hL = [Int(refAnchorL[0].rounded()), Int(refAnchorL[1].rounded())]
    let hR = [Int(refAnchorR[0].rounded()), Int(refAnchorR[1].rounded())]
    return (out, 0.0, hL, hR, scale, dx, dyTopDown)
}

func computeIoU(_ a: [UInt8], _ b: [UInt8], w: Int, h: Int) -> Double {
    var inter = 0, uni = 0
    for i in 0..<(w * h) {
        let aa = a[i * 4 + 3] > 128
        let bb = b[i * 4 + 3] > 128
        if aa && bb { inter += 1 }
        if aa || bb { uni += 1 }
    }
    return uni > 0 ? Double(inter) / Double(uni) : 0.0
}

func savePNG(_ buf: [UInt8], w: Int, h: Int, path: String, optimize: Bool = false) {
    let cg = makeCGImage(buf, w: w, h: h)
    let rep = NSBitmapImageRep(cgImage: cg)
    let data = rep.representation(using: .png, properties: [:])!
    try! data.write(to: URL(fileURLWithPath: path))
    if optimize && FileManager.default.fileExists(atPath: ffmpegBin) && ffmpegBin.hasSuffix("ffmpeg") {
        let tmp = path + ".opt.png"
        let p = Process()
        p.executableURL = URL(fileURLWithPath: ffmpegBin)
        p.standardInput = FileHandle.nullDevice
        p.arguments = ["-nostdin", "-y", "-loglevel", "error", "-i", path, "-compression_level", "9", "-pred", "mixed", tmp]
        try? p.run()
        p.waitUntilExit()
        if p.terminationStatus == 0,
           let oldAttr = try? FileManager.default.attributesOfItem(atPath: path),
           let newAttr = try? FileManager.default.attributesOfItem(atPath: tmp),
           let oldSz = oldAttr[.size] as? Int,
           let newSz = newAttr[.size] as? Int,
           newSz < oldSz {
            try? FileManager.default.removeItem(atPath: path)
            try? FileManager.default.moveItem(atPath: tmp, toPath: path)
        } else {
            try? FileManager.default.removeItem(atPath: tmp)
        }
    }
}

var anchorsOut: [String: Any] = [:]
var allPassed = true

let pvCell = 300
let pvW = pvCell * 5
let pvH = pvCell * heroes.count
var pvBuf = [UInt8](repeating: 0, count: pvW * pvH * 4)
let cs = CGColorSpaceCreateDeviceRGB()
let pvCtx = CGContext(data: &pvBuf, width: pvW, height: pvH, bitsPerComponent: 8, bytesPerRow: pvW * 4,
                      space: cs, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
pvCtx.setFillColor(red: 0.09, green: 0.12, blue: 0.20, alpha: 1.0)
pvCtx.fill(CGRect(x: 0, y: 0, width: pvW, height: pvH))

let zmCell = 220
let zmW = zmCell * 5
let zmH = zmCell * heroes.count
var zmBuf = [UInt8](repeating: 0, count: zmW * zmH * 4)
let zmCtx = CGContext(data: &zmBuf, width: zmW, height: zmH, bitsPerComponent: 8, bytesPerRow: zmW * 4,
                      space: cs, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
zmCtx.setFillColor(red: 0.09, green: 0.12, blue: 0.20, alpha: 1.0)
zmCtx.fill(CGRect(x: 0, y: 0, width: zmW, height: zmH))
zmCtx.interpolationQuality = .high

let onlyIds = CommandLine.arguments.count > 1 ? Set(CommandLine.arguments.dropFirst()) : nil

for (rowIdx, hero) in heroes.enumerated() {
    if let only = onlyIds, !only.contains(hero.id) { continue }
    let basePath = "\(facesDir)/\(hero.id)_v2_base.png"
    let (baseBuf, bW, bH) = loadRGBA(basePath)
    guard bW == 2048 && bH == 1024 else {
        fatalError("Expected 2048x1024 base sprite for \(hero.id), got \(bW)x\(bH)")
    }
    let cell0 = cropCell0(basePath)
    let refBox = alphaBBox(cell0, w: 512, h: 512)

    let outW = 2048, outH = 1536
    var sheetBuf = [UInt8](repeating: 0, count: outW * outH * 4)
    let sCtx = CGContext(data: &sheetBuf, width: outW, height: outH, bitsPerComponent: 8, bytesPerRow: outW * 4,
                         space: cs, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
    sCtx.clear(CGRect(x: 0, y: 0, width: outW, height: outH))
    let baseCG = makeCGImage(baseBuf, w: 2048, h: 1024)
    // In CG bottom-up coords, rows 0..1 go at top (y = 512, h = 1024)
    sCtx.draw(baseCG, in: CGRect(x: 0, y: 512, width: 2048, height: 1024))

    var heroAnchors: [[String: Any]] = []
    var rowImgs: [([UInt8], String, Double, [Int], [Int])] = [
        (cell0, "0:ready", 1.0, [Int(hero.hL[0]), Int(hero.hL[1])], [Int(hero.hR[0]), Int(hero.hR[1])])
    ]

    for (ei, expr) in exprs.enumerated() {
        let fp = "\(facesDir)/\(hero.id)_\(expr).png"
        guard FileManager.default.fileExists(atPath: fp) else {
            print("[SKIP] missing \(fp)")
            allPassed = false
            continue
        }
        let (raw512, rw, rh) = loadRGBA(fp, targetW: 512, targetH: 512)
        let keyed = chromaKey(raw512, w: rw, h: rh)
        let aligned = alignCell(keyed, refBox: refBox, refAnchorL: hero.hL, refAnchorR: hero.hR)
        let iou = computeIoU(cell0, aligned.buf, w: 512, h: 512)
        let ok = iou >= 0.90
        if !ok { allPassed = false }
        print(String(format: "[FACE] %@_%@ | IoU=%.4f | scale=%.3f | dx=%.1f dy=%.1f | pass=%@",
                     hero.id, expr, iou, aligned.scale, aligned.dx, aligned.dy, ok ? "TRUE" : "FALSE"))

        let cellCG = makeCGImage(aligned.buf, w: 512, h: 512)
        // Row 2 in bottom-up CG is y = 0
        sCtx.draw(cellCG, in: CGRect(x: ei * 512, y: 0, width: 512, height: 512))
        heroAnchors.append([
            "expr": expr,
            "cell": 8 + ei,
            "iou": Double((iou * 10000).rounded() / 10000),
            "pxHandL": aligned.hL,
            "pxHandR": aligned.hR,
        ])
        rowImgs.append((aligned.buf, "\(8 + ei):\(expr)", iou, aligned.hL, aligned.hR))
    }

    anchorsOut[hero.id] = heroAnchors

    if heroAnchors.count == 4 {
        let outPath = "\(outSpritesDir)/\(hero.id)_v2.png"
        savePNG(sheetBuf, w: outW, h: outH, path: outPath, optimize: true)
        let sz = ((try? FileManager.default.attributesOfItem(atPath: outPath)[.size] as? Int) ?? 0) / 1024
        print("[SHEET] \(hero.id)_v2.png (2048x1536) = \(sz) KB")
    }

    // Draw preview row
    let py = (heroes.count - 1 - rowIdx) * pvCell
    for (ci, item) in rowImgs.enumerated() {
        let px = ci * pvCell
        let imgCG = makeCGImage(item.0, w: 512, h: 512)
        pvCtx.draw(imgCG, in: CGRect(x: px, y: py, width: pvCell, height: pvCell))

        // Hand anchor crosshairs
        let sc = Double(pvCell) / 512.0
        for (hp, col) in [(item.3, (1.0, 0.2, 0.3)), (item.4, (0.0, 0.95, 0.85))] {
            let hx = Double(px) + Double(hp[0]) * sc
            let hy = Double(py) + Double(512 - hp[1]) * sc
            pvCtx.setStrokeColor(red: col.0, green: col.1, blue: col.2, alpha: 0.95)
            pvCtx.setLineWidth(2.0)
            pvCtx.strokeEllipse(in: CGRect(x: hx - 6, y: hy - 6, width: 12, height: 12))
            pvCtx.move(to: CGPoint(x: hx - 10, y: hy))
            pvCtx.addLine(to: CGPoint(x: hx + 10, y: hy))
            pvCtx.move(to: CGPoint(x: hx, y: hy - 10))
            pvCtx.addLine(to: CGPoint(x: hx, y: hy + 10))
            pvCtx.strokePath()
        }

        // Border line
        pvCtx.setStrokeColor(red: 0.25, green: 0.32, blue: 0.45, alpha: 0.7)
        pvCtx.setLineWidth(1.0)
        pvCtx.stroke(CGRect(x: px, y: py, width: pvCell, height: pvCell))

        // 300% face/neck/shoulder zoom (top-down y: 18, w: 200, h: 200 -> CGImage.cropping uses top-left origin!)
        let zpx = ci * zmCell
        let zpy = (heroes.count - 1 - rowIdx) * zmCell
        if let cropFace = imgCG.cropping(to: CGRect(x: 156, y: 18, width: 200, height: 200)) {
            zmCtx.draw(cropFace, in: CGRect(x: zpx, y: zpy, width: zmCell, height: zmCell))
        }
        zmCtx.setStrokeColor(red: 0.25, green: 0.32, blue: 0.45, alpha: 0.7)
        zmCtx.setLineWidth(1.0)
        zmCtx.stroke(CGRect(x: zpx, y: zpy, width: zmCell, height: zmCell))
    }
}

savePNG(pvBuf, w: pvW, h: pvH, path: outPreview, optimize: false)
savePNG(zmBuf, w: zmW, h: zmH, path: outZoomPreview, optimize: false)
let jsonData = try! JSONSerialization.data(withJSONObject: anchorsOut, options: [.prettyPrinted, .sortedKeys])
try! jsonData.write(to: URL(fileURLWithPath: outAnchorsJson))
print("[PREVIEW]", outPreview)
print("[ZOOM_PREVIEW]", outZoomPreview)
print("[ANCHORS]", outAnchorsJson)
print("[ALL_PASS]", allPassed)
