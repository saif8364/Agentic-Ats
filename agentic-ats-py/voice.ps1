$ErrorActionPreference="Stop"
Add-Type -AssemblyName System.Speech
$voice=New-Object System.Speech.Synthesis.SpeechSynthesizer
$voice.SelectVoice("Microsoft Zira Desktop")
$voice.Rate=-1
foreach($line in Get-Content -Encoding UTF8 narration.txt){
    $number=$line.Substring(0,2)
    $voice.SetOutputToWaveFile((Join-Path $PWD "private/demo/$number.wav"))
    $voice.Speak($line.Split('|')[1])
    $voice.SetOutputToNull()
}
$voice.Dispose()
