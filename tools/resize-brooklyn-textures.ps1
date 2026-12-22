[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)]
  [string]$InputDirectory,
  [string]$OutputDirectory = "",
  [switch]$Apply
)

$ErrorActionPreference = "Stop"
if ([string]::IsNullOrWhiteSpace($OutputDirectory)) {
  $OutputDirectory = Join-Path $PSScriptRoot "..\public\assets\textures\brooklyn"
}
$sources = @(Get-ChildItem -LiteralPath $InputDirectory -Filter "*_1k.jpg" -File | Sort-Object Name)
if ($sources.Count -ne 15) {
  throw "Expected exactly 15 *_1k.jpg inputs in '$InputDirectory'; found $($sources.Count)."
}

if (-not $Apply) {
  Write-Output "Dry run: $($sources.Count) 1K maps will be resized to 512px."
  Write-Output "Re-run with -Apply to write outputs to '$OutputDirectory'."
  return
}

Add-Type -AssemblyName System.Drawing
$drawingAssembly = [System.Drawing.Bitmap].Assembly.Location
Add-Type -TypeDefinition @'
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;

public static class BrooklynTextureResize
{
    private sealed class Tap
    {
        public int Index;
        public double Weight;
    }

    private static double Sinc(double value)
    {
        if (Math.Abs(value) < 1e-8) return 1.0;
        double angle = Math.PI * value;
        return Math.Sin(angle) / angle;
    }

    private static int Wrap(int value, int size)
    {
        int wrapped = value % size;
        return wrapped < 0 ? wrapped + size : wrapped;
    }

    private static Tap[][] BuildTaps(int sourceSize, int targetSize)
    {
        double scale = (double)sourceSize / targetSize;
        double support = 3.0 * Math.Max(1.0, scale);
        Tap[][] result = new Tap[targetSize][];

        for (int target = 0; target < targetSize; target++)
        {
            double center = (target + 0.5) * scale - 0.5;
            int first = (int)Math.Ceiling(center - support);
            int last = (int)Math.Floor(center + support);
            Tap[] taps = new Tap[last - first + 1];
            double total = 0.0;

            for (int i = first; i <= last; i++)
            {
                double distance = (center - i) / scale;
                double weight = Math.Abs(distance) < 3.0
                    ? Sinc(distance) * Sinc(distance / 3.0)
                    : 0.0;
                Tap tap = new Tap { Index = Wrap(i, sourceSize), Weight = weight };
                taps[i - first] = tap;
                total += weight;
            }

            if (Math.Abs(total) < 1e-12) throw new InvalidOperationException("Lanczos filter has zero total weight.");
            for (int i = 0; i < taps.Length; i++) taps[i].Weight /= total;
            result[target] = taps;
        }

        return result;
    }

    private static byte ToByte(double value)
    {
        return (byte)Math.Max(0.0, Math.Min(255.0, Math.Round(value)));
    }

    public static Bitmap Resize(Bitmap source, int targetWidth, int targetHeight, bool normalMap)
    {
        int sourceWidth = source.Width;
        int sourceHeight = source.Height;
        Rectangle sourceRect = new Rectangle(0, 0, sourceWidth, sourceHeight);
        BitmapData sourceData = source.LockBits(sourceRect, ImageLockMode.ReadOnly, PixelFormat.Format24bppRgb);

        try
        {
            int sourceStride = Math.Abs(sourceData.Stride);
            byte[] sourcePixels = new byte[sourceStride * sourceHeight];
            Marshal.Copy(sourceData.Scan0, sourcePixels, 0, sourcePixels.Length);
            Tap[][] horizontalTaps = BuildTaps(sourceWidth, targetWidth);
            Tap[][] verticalTaps = BuildTaps(sourceHeight, targetHeight);
            double[] horizontal = new double[targetWidth * sourceHeight * 3];
            double[] resized = new double[targetWidth * targetHeight * 3];

            for (int y = 0; y < sourceHeight; y++)
            {
                int sourceRow = y * sourceStride;
                for (int x = 0; x < targetWidth; x++)
                {
                    int targetIndex = (y * targetWidth + x) * 3;
                    foreach (Tap tap in horizontalTaps[x])
                    {
                        int sourceIndex = sourceRow + tap.Index * 3;
                        horizontal[targetIndex] += sourcePixels[sourceIndex] * tap.Weight;
                        horizontal[targetIndex + 1] += sourcePixels[sourceIndex + 1] * tap.Weight;
                        horizontal[targetIndex + 2] += sourcePixels[sourceIndex + 2] * tap.Weight;
                    }
                }
            }

            for (int y = 0; y < targetHeight; y++)
            {
                for (int x = 0; x < targetWidth; x++)
                {
                    int targetIndex = (y * targetWidth + x) * 3;
                    foreach (Tap tap in verticalTaps[y])
                    {
                        int sourceIndex = (tap.Index * targetWidth + x) * 3;
                        resized[targetIndex] += horizontal[sourceIndex] * tap.Weight;
                        resized[targetIndex + 1] += horizontal[sourceIndex + 1] * tap.Weight;
                        resized[targetIndex + 2] += horizontal[sourceIndex + 2] * tap.Weight;
                    }

                    if (normalMap)
                    {
                        double nx = resized[targetIndex + 2] / 127.5 - 1.0;
                        double ny = resized[targetIndex + 1] / 127.5 - 1.0;
                        double nz = resized[targetIndex] / 127.5 - 1.0;
                        double length = Math.Sqrt(nx * nx + ny * ny + nz * nz);
                        if (length < 1e-8)
                        {
                            nx = 0.0;
                            ny = 0.0;
                            nz = 1.0;
                        }
                        else
                        {
                            nx /= length;
                            ny /= length;
                            nz /= length;
                        }
                        resized[targetIndex] = (nz + 1.0) * 127.5;
                        resized[targetIndex + 1] = (ny + 1.0) * 127.5;
                        resized[targetIndex + 2] = (nx + 1.0) * 127.5;
                    }
                }
            }

            Bitmap target = new Bitmap(targetWidth, targetHeight, PixelFormat.Format24bppRgb);
            BitmapData targetData = target.LockBits(
                new Rectangle(0, 0, targetWidth, targetHeight),
                ImageLockMode.WriteOnly,
                PixelFormat.Format24bppRgb);
            try
            {
                int targetStride = Math.Abs(targetData.Stride);
                byte[] targetPixels = new byte[targetStride * targetHeight];
                for (int y = 0; y < targetHeight; y++)
                {
                    for (int x = 0; x < targetWidth; x++)
                    {
                        int pixelIndex = (y * targetWidth + x) * 3;
                        int outputIndex = y * targetStride + x * 3;
                        targetPixels[outputIndex] = ToByte(resized[pixelIndex]);
                        targetPixels[outputIndex + 1] = ToByte(resized[pixelIndex + 1]);
                        targetPixels[outputIndex + 2] = ToByte(resized[pixelIndex + 2]);
                    }
                }
                Marshal.Copy(targetPixels, 0, targetData.Scan0, targetPixels.Length);
            }
            finally
            {
                target.UnlockBits(targetData);
            }
            return target;
        }
        finally
        {
            source.UnlockBits(sourceData);
        }
    }
}
'@ -ReferencedAssemblies $drawingAssembly

$jpegCodec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() |
  Where-Object { $_.MimeType -eq "image/jpeg" } |
  Select-Object -First 1
if (-not $jpegCodec) {
  throw "The local System.Drawing JPEG encoder is unavailable."
}
[void][System.IO.Directory]::CreateDirectory($OutputDirectory)

foreach ($file in $sources) {
  $source = [System.Drawing.Bitmap]::new($file.FullName)
  $target = $null
  $parameters = $null
  $qualityParameter = $null
  $tempPath = Join-Path $OutputDirectory (($file.Name -replace "_1k\.jpg$", "_512.jpg") + ".tmp")

  try {
    if ($source.Width -ne 1024 -or $source.Height -ne 1024) {
      throw "Expected a 1024x1024 source: $($file.FullName) ($($source.Width)x$($source.Height))."
    }
    $normalMap = $file.Name -match "_nor_gl_"
    $quality = if ($file.Name -match "_diff_") { 86L } else { 92L }
    $target = [BrooklynTextureResize]::Resize($source, 512, 512, $normalMap)
    $qualityParameter = [System.Drawing.Imaging.EncoderParameter]::new(
      [System.Drawing.Imaging.Encoder]::Quality,
      $quality)
    $parameters = [System.Drawing.Imaging.EncoderParameters]::new(1)
    $parameters.Param[0] = $qualityParameter
    $target.Save($tempPath, $jpegCodec, $parameters)

    $outputPath = Join-Path $OutputDirectory ($file.Name -replace "_1k\.jpg$", "_512.jpg")
    Move-Item -LiteralPath $tempPath -Destination $outputPath -Force
    Write-Output "$($file.Name) -> $(Split-Path -Leaf $outputPath), quality $quality"
  }
  finally {
    if (Test-Path -LiteralPath $tempPath) {
      Remove-Item -LiteralPath $tempPath -Force
    }
    if ($parameters) { $parameters.Dispose() }
    if ($qualityParameter) { $qualityParameter.Dispose() }
    if ($target) { $target.Dispose() }
    $source.Dispose()
  }
}
