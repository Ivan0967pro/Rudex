using System;
using System.Drawing;
using System.Windows.Forms;
using System.Threading;
using System.Diagnostics;
using System.Collections.Generic;
using System.Globalization;
using WinPilot;
using Map=System.Collections.Generic.Dictionary<string,object>;

// Integration fixture. The engine is hosted by the test and scoped to this
// form's own HWND. No desktop-wide capture, foreground input, or shell calls.
class WindowBench : Form {
    Button btn = new Button();
    Label label = new Label();
    int hits;
    long clicked;
    readonly bool live;
    readonly bool stream;
    long hwnd;
    Point target;
    int count;
    protected override bool ShowWithoutActivation { get {return true;} }
    WindowBench(int n, bool enableLive, bool enableStream) {
        stream=enableStream;
        live=enableLive;
        count=n; Text="Rudex | PC test"; ShowInTaskbar=false;
        StartPosition=FormStartPosition.Manual; Bounds=new Rectangle(50,90,600,330);
        btn.Bounds=new Rectangle(24,22,260,75); btn.Text="Test click";
        label.Bounds=new Rectangle(24,110,440,64); label.Text="Result000";
        label.Font=new Font(FontFamily.GenericSansSerif,18);
        for(int i=0;i<8;i++) Controls.Add(new Label {Left=24+i*66,Top=200,Width=62,Height=46,BackColor=Color.FromArgb(25*i,50,218-16*i),Text="Item"+i});
        btn.Click+=delegate {Interlocked.Exchange(ref clicked,Stopwatch.GetTimestamp());label.Text="Result"+Interlocked.Increment(ref hits).ToString("D3"); label.Refresh();};
        Controls.Add(btn); Controls.Add(label);
        Shown+=delegate {
            hwnd=Handle.ToInt64();target=btn.PointToScreen(new Point(120,30));
            if(stream) {
                Console.WriteLine(hwnd); Console.Out.Flush();
                var closer=new Thread(delegate() {Console.ReadLine(); BeginInvoke((Action)Close);});
                closer.IsBackground=true; closer.Start(); return;
            }
            Thread worker=new Thread(RunCases);worker.IsBackground=true;worker.SetApartmentState(ApartmentState.MTA);worker.Start();
        };
    }
    void RunCases(){
        try{
            Thread.Sleep(410);
            var router=new CommandRouter();
            var cases = live ? new[]{"plain","live","assert","named"} : new[]{"basic","assert","plain","image"};
            if(live && Environment.GetEnvironmentVariable("RUDEX_BENCH_REVERSE")=="1") Array.Reverse(cases);
            foreach(string mode in cases) {
                for(int sample=-2;sample<count;sample++) {
                    int next=Volatile.Read(ref hits)+1;
                    string want="Result"+next.ToString("D3");
                    var steps=new List<object>{ new Map{{"op","click"},{"x",target.X},{"y",target.Y}} };
                    if(mode=="assert"||mode=="image")steps.Add(new Map{{"op","expect_element"},{"expect",want},{"timeout_ms",1000}});
                    var args=new Map{{"hwnd",hwnd},{"actions",steps},{"background",true},{"hud",false},
                        {"after",mode=="basic"?"none":mode=="image"?"screenshot":"observe"},{"max_width",320},{"quality",55},{"inline",true},{"save_to_disk",false}};
                    if(mode=="live" || mode=="named")args["after"]="live";
                    if(mode=="named")args["live_expect"]=want;
                    long start=Stopwatch.GetTimestamp();
                    var sw=Stopwatch.StartNew();
                    Map result=router.Execute("desktop_run",args);
                    var ms=sw.Elapsed.TotalMilliseconds;
                    if(!(bool)result["ok"])throw new Exception(mode+" "+result["error"]+"; expected "+next+", actual "+Volatile.Read(ref hits));
                    if(!SpinWait.SpinUntil(()=>Volatile.Read(ref hits)==next,500))throw new Exception("Click missed/duplicated "+next+" "+hits);
                    bool valid=mode=="basic"||mode=="image"||(result.ContainsKey("after_dsl") && result["after_dsl"].ToString().Contains(want));
                    if(!valid)throw new Exception("Stale after_dsl: "+String.Join(",",result.Keys));
                    int bytes=result.ContainsKey("_inline_image_base64")?result["_inline_image_base64"].ToString().Length:0;
                    if(mode=="image" && bytes==0) throw new Exception("Missing inline picture");
                    if(mode=="named" && (string)result["live_status"]!="matched")throw new Exception("No verified match");
                    var line=String.Format("{0},{1},{2:F3},{3},{4},{5}",mode,sample,ms,next,bytes,result.ContainsKey("after_wait_skipped")?1:0);
                    if(live)line+=String.Format(",{0:F3},{1},{2}",(Interlocked.Read(ref clicked)-start)*1000.0/Stopwatch.Frequency,
                        result.ContainsKey("live_status")?result["live_status"]:"legacy",result.ContainsKey("live_events")?result["live_events"]:0);
                    Console.WriteLine(line);
                    Thread.Sleep(15);
                }
            }
        } catch(Exception ex){Console.Error.WriteLine(ex.Message);Environment.ExitCode=1;}
        finally{BeginInvoke((Action)Close);}
    }
    [STAThread] static void Main(string[] argv) {
        CultureInfo.DefaultThreadCurrentCulture=CultureInfo.InvariantCulture;
        Application.EnableVisualStyles();
        int n;
        if((argv.Length!=1 && !(argv.Length==2 && (argv[1]=="--live" || argv[1]=="--stream"))) || !Int32.TryParse(argv[0],out n) || n<1 || n>100) throw new ArgumentException("Expected 1..100 samples");
        Application.Run(new WindowBench(n,argv.Length==2,argv.Length==2 && argv[1]=="--stream"));
    }
}
