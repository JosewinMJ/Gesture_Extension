# Powershell script to generate icon PNGs for the Chrome Extension
Add-Type -AssemblyName System.Drawing

$workspaceDir = "d:\VOL C\My_Projects\extension_gesture"
$iconsDir = Join-Path $workspaceDir "icons"

if (-not (Test-Path $iconsDir)) {
    New-Item -ItemType Directory -Path $iconsDir | Out-Null
}

function Create-Icon($size, $filename) {
    $bmp = New-Object System.Drawing.Bitmap $size, $size
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    
    # Enable high quality drawing
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAlias
    
    # Background: Rounded dark slate circle
    $backColor = [System.Drawing.Color]::FromArgb(255, 18, 18, 24)
    $g.Clear([System.Drawing.Color]::Transparent)
    
    $brush = New-Object System.Drawing.SolidBrush $backColor
    $g.FillEllipse($brush, 2, 2, $size - 4, $size - 4)
    
    # Border: Glowing Cyan/Purple Gradient
    $penColor = [System.Drawing.Color]::FromArgb(255, 0, 240, 255)
    $pen = New-Object System.Drawing.Pen $penColor, ($size / 16)
    $g.DrawEllipse($pen, 2, 2, $size - 4, $size - 4)
    
    # Icon graphic: Simple hand silhouette or "G" (Gesture) text in the middle
    $textColor = [System.Drawing.Color]::FromArgb(255, 0, 240, 255)
    $textBrush = New-Object System.Drawing.SolidBrush $textColor
    
    # Use a large font size relative to the icon size
    $fontSize = [float]($size * 0.45)
    $font = [System.Drawing.Font]::new("Segoe UI", [float]$fontSize, [System.Drawing.FontStyle]::Bold)
    
    # Measure text size to center it
    $text = "✋"
    $sf = New-Object System.Drawing.StringFormat
    $sf.Alignment = [System.Drawing.StringAlignment]::Center
    $sf.LineAlignment = [System.Drawing.StringAlignment]::Center
    
    $rect = New-Object System.Drawing.RectangleF 0, 0, $size, $size
    $g.DrawString($text, $font, $textBrush, $rect, $sf)
    
    # Save the bitmap
    $outputPath = Join-Path $iconsDir $filename
    $bmp.Save($outputPath, [System.Drawing.Imaging.ImageFormat]::Png)
    
    # Clean up
    $font.Dispose()
    $textBrush.Dispose()
    $pen.Dispose()
    $brush.Dispose()
    $g.Dispose()
    $bmp.Dispose()
    
    Write-Host "Generated $filename ($size x $size)"
}

Create-Icon 16 "icon16.png"
Create-Icon 48 "icon48.png"
Create-Icon 128 "icon128.png"
