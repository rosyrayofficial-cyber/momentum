// Atlas in Chinese. The app is written in English; this lays Chinese over what is on the page, and keeps
// doing so as the page changes. A sentence it doesn't know stays as it was, so a person's own words and
// what the AI writes (already in their language) are left alone.

import { STEPS } from './zh-steps.js?v=49';
import { useWords } from './words.js?v=49';

// English|Chinese, one sentence to a line.
const WORDS = `
.|。
Opening…|正在打开…
Try again|再试一次
Sign in|登录
Skip|跳过
I’m Atlas.|我是 Atlas。
Say what needs doing. I’ll hand you|说出要做的事，我来告诉你
the next step|下一步
Example|示例
“Pitch to investors”|“向投资人做路演”
Open your slides and type the title.|打开幻灯片，打上标题。
“Reply to Sam”|“回复 Sam”
Open the message and type “Hi”.|打开消息，先打个“嗨”。
“Clean the kitchen”|“打扫厨房”
Put one plate in the sink.|把一个盘子放进水槽。
Show me how|演示给我看
One Step|一次
At A Time.|一步。
Start a timer and go. Stuck?|开个计时器就动手。卡住了？
Ask me|问我
. I’ll draft, outline or plan it with you.|。我和你一起起草、列提纲或做计划。
Ask my professor for two more days.|帮我向教授多要两天时间。
Subject: Two more days?|主题：能再宽限两天吗？
Hi [name], could I hand it in on Friday? The outline is done.|[姓名]您好，我能周五再交吗？提纲已经写好了。
Try it|试一试
What’s First?|先做什么？
One thing you want done.|一件你想完成的事。
No account needed.|不需要账号。
Write a pitch|写一份路演稿
Reply to an email|回一封邮件
Study for a test|准备考试
Show my first step|看看我的第一步
Your First|你的
Step.|第一步。
Task|任务
Next step|下一步
Make it smaller|再拆小一点
Start 5 minutes|开始 5 分钟
Not now?|现在不想做？
Keep it for later|留到以后
Done|完成
Help me|帮帮我
5 min|5 分钟
Not now|以后再说
What needs doing?|有什么要做的？
Tell me above. I’ll give you|在上面告诉我，我给你
one next step|一个下一步
Write the investor update|写投资人周报
Email 5 leads|给 5 个潜在客户发邮件
Ship the landing page|上线落地页
When?|什么时候？
Undo|撤销
Tell Atlas|告诉 Atlas
Stop|停止
Task:|任务：
Done, or 5 more?|完成了，还是再来 5 分钟？
5 more minutes|再来 5 分钟
Pause|暂停
Tasks|任务
To do|待办
Reminders are off.|提醒已关闭。
Switch on|打开
Nothing finished yet.|还没有完成的事。
Your list is clear.|清单已经清空。
Your week|本周
The steps you do this week show up here.|这周做过的步骤会显示在这里。
I did something yesterday|我昨天做了点事
Finished|已完成
One thing I noticed|我注意到一件事
Pick Monday’s first thing|选好周一的第一件事
You|我的
Install|安装
Reminders|提醒
Turn on reminders|开启提醒
Morning message|早间消息
Off|关
At 18:00, if I haven’t started|18:00 时，如果我还没开始
Message when the timer ends|计时结束时发消息
Monday message after quiet days|几天没动静后，周一发消息
Task names on lock screen|锁屏上显示任务名
Turn off reminders|关闭提醒
Timer length|计时时长
Fit step|按步骤
10 min|10 分钟
25 min|25 分钟
Sounds|音效
Sounds by Google (Material Design), Creative Commons Attribution 4.0, trimmed and made quieter.|音效来自 Google（Material Design），采用 Creative Commons Attribution 4.0 许可，经过剪短并调低音量。
Days in a row on Home|首页显示连续天数
Use on more than one phone|在多部手机上使用
Sign out|退出登录
More settings|更多设置
Read answers aloud|朗读回答
Background music|背景音乐
Sound volume|音量
Buzz when I finish|完成时震动
Reduce motion|减弱动画
Your data|你的数据
Without an account, your words stay on this phone.|没有账号时，你写的内容只保存在这部手机上。
With an account, your tasks and timer history are also saved online, by a company called Supabase. The person who runs this app can read them.|有账号时，你的任务和计时记录也会由一家叫 Supabase 的公司保存在网上。运营这个应用的人能看到它们。
With reminders on, this phone’s notification address is saved with your account. Apple or Google delivers each message without being able to read it.|开启提醒后，这部手机的通知地址会保存在你的账号里。消息由 Apple 或 Google 送达，他们无法阅读内容。
With an account, what you tell Atlas, and a task’s name and its steps, also go to an AI service. When you ask for help with a task, what you write or say in that chat goes there too. When you talk to Atlas, the recording goes there to be written down. A company called Vercel passes it on. Atlas doesn’t keep the recording. Help chats are saved on this phone only, and go when the task is finished or deleted.|有账号时，你告诉 Atlas 的话、任务名称和步骤也会发送给 AI 服务。请求帮助时，你在聊天里写的或说的内容也会发送过去。和 Atlas 说话时，录音会发送过去转成文字。中间由一家叫 Vercel 的公司转发。Atlas 不保留录音。帮助聊天只保存在这部手机上，任务完成或删除后一起清除。
Delete my data removes everything on this phone. If you are signed in, it also removes your account and online copy. It can’t take back words already sent to the AI. Other phones keep their copy.|“删除我的数据”会清除这部手机上的全部内容。如果已登录，账号和网上的副本也会删除。已经发给 AI 的内容无法收回。其他手机仍保留各自的副本。
Export my data|导出我的数据
Start over|重新开始
Delete my data|删除我的数据
Close|关闭
Your tasks|你的任务
Make my list|生成清单
I’m done talking|我说完了
Start the first one|从第一个开始
Say more|再说点
Type instead|改用打字
Hear it again|再听一遍
Sign in to talk|登录后可以语音
Atlas is an AI. Check what it writes.|Atlas 是 AI，请核对它写的内容。
Sign in and I’ll work on this with you.|登录后，我和你一起做。
Your message|你的消息
Home|首页
Get reminders|开启提醒
Want a morning message?|想要早间消息吗？
Each morning: what’s on today and your first step. You can change this on the You tab.|每天早上告诉你今天有什么、第一步是什么。以后可在“我的”里修改。
At 7:00|7:00
At 8:00|8:00
At 9:00|9:00
Remind me|提醒我
In 1 hour|1 小时后
Tonight at 20:00|今晚 20:00
Tomorrow at 9:00|明天 9:00
Or pick a time|或自己选时间
Set reminder|设置提醒
Remove reminder|移除提醒
What’s in the way?|是什么挡住了你？
Don’t know how|不知道怎么做
Don’t want to|不想做
Not today|今天不行
Not needed|不需要了
Back to the full step|回到完整步骤
Fresh start.|重新出发。
What matters now?|现在什么最重要？
Clear old dates|清除过期日期
Name|名称
Due|截止
Do this one|做这个
Delete|删除
Copy|复制
Open in email|用邮件打开
Not finished|还没做完
Monday’s first thing|周一的第一件事
I’ll put it first on Monday at 09:00.|周一 09:00 我会把它排在最前面。
That was the last step.|这是最后一步。
Task finished|任务完成
There’s more to do|还有事要做
Done.|完成。
Nothing else has to happen today.|今天没有别的必须做的事了。
Time|时间
Steps|步数
Done today|今天完成
Continue|继续
Delete everything?|删除全部内容？
Keep my data|保留数据
Delete everything|全部删除
Start over?|重新开始？
Email|邮箱
Password, at least 8 characters|密码，至少 8 个字符
Tasks on this phone will be saved online too. The person who runs this app can read them.|这部手机上的任务也会保存到网上。运营这个应用的人能看到它们。
Create account|创建账号
Sign out?|退出登录？
Stay signed in|保持登录
Type it here|在这里输入
What do you want done?|你想完成什么？
Say it|说出来
Help me with this|帮我做这个
Up today|今天还有
Tell Atlas…|告诉 Atlas…
Talk to Atlas|和 Atlas 说话
Keep the timer running and go Home|继续计时并回到首页
Done, next step|完成，下一步
Which tasks|查看哪些任务
Back to Home|回到首页
Steps done each day|每天完成的步数
Install Atlas|安装 Atlas
Clean my room, then email Sam|打扫房间，然后给 Sam 发邮件
Chat|聊天
Type your answer|输入你的回答
Talk|说话
Send|发送
Main|主导航
That email and password don’t match.|邮箱和密码不匹配。
That email already has an account. Press Sign in.|这个邮箱已有账号。请点“登录”。
Choose a longer password.|请换一个更长的密码。
That email address doesn’t look right.|邮箱地址好像不对。
New accounts are switched off. Ask the app owner.|暂时不能注册新账号。请联系应用所有者。
The account can’t be used yet. Ask the app owner to turn off “Confirm email”.|账号暂时无法使用。请应用所有者关闭邮箱验证。
This phone holds another account’s tasks. Delete them on the You tab first.|这部手机上有另一个账号的任务。请先在“我的”里删除。
No connection. Try again when you’re online.|没有网络。联网后再试。
Too many tries. Wait a minute.|尝试次数太多，请等一分钟。
Syncing isn’t set up yet.|同步功能尚未设置。
Sign in to see your tasks on another phone.|登录后可在另一部手机上查看任务。
Use at least 8 characters.|至少 8 个字符。
One moment…|请稍等…
One moment.|请稍等。
One moment|请稍等
Signed in.|已登录。
That didn’t work. Try again.|没有成功，请再试。
Some changes haven’t synced yet. Signing out now would lose them.|有些改动还没同步。现在退出会丢失它们。
This removes the copy on this phone, with your help chats. Your account keeps your tasks and history.|这会清除这部手机上的副本和帮助聊天。任务和记录仍保存在账号里。
This removes the copy on this phone. Your account keeps everything.|这会清除这部手机上的副本。账号里的内容都保留。
Signed out.|已退出登录。
Couldn’t save on this phone. Try again.|无法保存到手机，请再试。
Still opening your tasks. If nothing appears, close the app and open it again.|还在打开任务。如果什么都没出现，请关掉应用再打开。
You’ve been signed out. Sign in again on the You tab.|你已被退出登录。请在“我的”里重新登录。
Couldn’t save. It’s on this phone and will sync when you’re online.|暂时没能上传。内容已在手机上，联网后会同步。
Atlas didn’t open. Your tasks are safe.|Atlas 没能打开。你的任务没有丢。
That’s your day.|今天的事做完了。
Next one|下一个
Whatever is left|剩下的部分
When, then?|那什么时候做？
Two minutes. Then stop if you like.|就两分钟。之后想停就停。
Deleted.|已删除。
Deleted|已删除
Old dates cleared.|过期日期已清除。
Saved on this phone|已保存在手机上
Offline. Saved on this phone; will sync later|离线。已保存在手机上，稍后同步
Synced just now|刚刚已同步
Write down what’s left.|把剩下的写下来。
That task was finished on your other phone.|这个任务已在另一部手机上完成。
Finding…|正在找…
You’re in. Now this one.|你已经开始了。接下来这个。
Resume|继续
Time’s up.|时间到。
Time’s up. Done?|时间到。做完了吗？
Time’s up|时间到
Last minute|最后一分钟
Selected. Now copy it.|已选中，现在复制。
Copied|已复制
Copied.|已复制。
Mark task done|标记任务完成
Listening|正在听
Speaking|正在说
Not listening|没有在听
Change it|改一改
Your answer|你的回答
Message|消息
That’s all|就这些
Let me talk|让我说
Check for their reply.|看看对方回了没有。
Look for their reply.|找找对方的回复。
Day to remind me|提醒日期
Remind me then|到时提醒我
Which day?|哪一天？
No need|不用了
Sent it? Check back later.|发出去了？晚点回来看看。
I’ll remind you to look for a reply. I can’t read your email.|我会提醒你查看回复。我看不到你的邮件。
Remind me in 3 days|3 天后提醒我
Pick another day|换一天
It comes back tomorrow.|明天恢复。
That didn’t get through. Try again.|没发出去，请再试。
I didn’t catch that. Say it again, or type it.|我没听清。再说一次，或者打字。
Your draft is ready.|草稿写好了。
Still answering. Send it in a moment.|还在回答，稍后再发。
The microphone isn’t available. Type it instead.|麦克风用不了，请打字。
Recording didn’t work on this phone. Type it instead.|这部手机录音失败，请打字。
That was very short. Tap Talk and try again.|太短了。点“说话”再试一次。
I didn’t hear anything. Tap Talk when you’re ready.|什么也没听到。准备好了点“说话”。
Put Atlas on your home screen, so it opens in one tap.|把 Atlas 放到主屏幕，一点即开。
Add Atlas to your home screen: tap Share (maybe behind the three dots), then Add to Home Screen. Tasks saved in Safari don’t move across.|添加到主屏幕：点“分享”（可能藏在三个点里），再点“添加到主屏幕”。保存在 Safari 里的任务不会带过去。
Writing it down…|正在记下…
Didn’t catch that. Try again, or type it.|没听清。再试一次，或者打字。
That was your free try. Change it if I heard wrong.|免费试用用掉了。听错了可以改。
No free tries left today. Type it here.|今天的免费次数用完了，请打字。
That didn’t work. Type it here.|没有成功，请在这里打字。
Listening. Tap again when you’re done.|正在听。说完再点一下。
No microphone here. Type it instead.|这里没有麦克风，请打字。
Didn’t hear you. Try again, or type it.|没听到。再试一次，或者打字。
Time. Start here.|时间到了。从这里开始。
Nothing due today. Get ahead.|今天没有到期的事。往前赶一赶。
Smallest move.|最小的一步。
Smaller.|拆小了。
Good to see you. Start with this one.|很高兴见到你。从这个开始。
That’s today. Stop, or pull one forward.|今天的做完了。可以停了，或者再提前做一件。
Today’s one|今天这一件
Still stuck?|还是卡住了？
Back to the timer. Time’s up.|回到计时器。时间到了。
What’s the one thing?|最重要的一件事是什么？
All done for today.|今天全部完成。
Nothing due today.|今天没有到期的事。
Pick tomorrow’s first thing above, or stop here.|在上面定好明天第一件事，或者就到这里。
Tell me above. I’ll give you one next step.|在上面告诉我，我给你一个下一步。
Hide|收起
See all|查看全部
I’ll message you at the times you set, and at 18:00 if you haven’t started on anything. Even when Atlas is closed.|我会在你设的时间发消息；如果到 18:00 你还什么都没开始，也会发一条。Atlas 关着时也能收到。
Sign in first. Reminders come from your account, so they reach you when Atlas is closed.|请先登录。提醒由账号发出，Atlas 关着时也能收到。
Add Atlas to your Home Screen first: tap Share, then Add to Home Screen. Open it there and sign in.|请先把 Atlas 添加到主屏幕：点“分享”，再点“添加到主屏幕”。从那里打开并登录。
This phone can’t get reminders from Atlas. Update its software, then try again.|这部手机收不到 Atlas 的提醒。请更新系统后再试。
Notifications are off for Atlas. Switch them on in your phone’s Settings, under Notifications.|Atlas 的通知已关闭。请在手机“设置”的“通知”里打开。
Reminder removed.|提醒已移除。
On. Say when, and I’ll message you.|已开启。说个时间，我发消息给你。
Couldn’t save that. Check your connection.|没能保存，请检查网络。
That didn’t work. Check your connection and try again.|没有成功。请检查网络后再试。
Pick a time that’s still ahead.|请选一个还没过去的时间。
This removes your account, everything synced to it, and the copy on this phone. It can’t be undone.|这会删除你的账号、同步的全部内容和这部手机上的副本。无法撤销。
You’re signed out, so this only removes the copy on this phone. To delete your account too, sign in first.|你未登录，所以只会删除这部手机上的副本。要连账号一起删除，请先登录。
This removes every task and timer from this phone. It can’t be undone.|这会清除这部手机上的所有任务和计时记录。无法撤销。
This clears every task and timer, and puts the settings back.|这会清空所有任务和计时记录，并恢复默认设置。
You stay signed in. It can’t be undone.|你保持登录状态。无法撤销。
You’re signed out, so your account keeps its copy and signing in brings it back.|你未登录，账号里的副本会保留，登录后即可找回。
It can’t be undone.|无法撤销。
Deleted from this phone.|已从这部手机删除。
Everything is deleted.|全部内容已删除。
Connect to the internet first. Nothing was deleted.|请先联网。什么都没有删除。
Sign in first, then delete. Nothing was deleted.|请先登录再删除。什么都没有删除。
Couldn’t delete. Try again.|删除失败，请再试。
Connect to the internet first. Nothing was cleared.|请先联网。什么都没有清除。
Sign in first, then start over. Nothing was cleared.|请先登录再重新开始。什么都没有清除。
Couldn’t start over. Try again.|没能重新开始，请再试。
Check that it’s finished.|确认一下是否做完了。
Today|今天
today|今天
Yesterday|昨天
yesterday|昨天
tomorrow|明天
Later|以后
No date|无日期
On Home|在首页
Change time|改时间
Saved.|已保存。
Here’s the plan.|计划来了。
I couldn’t answer just now. Try again.|刚才没能回答，请再试。
Sign in and I can answer that.|登录后我就能回答。
Writing the plan.|正在写计划。
No task in that. Tell me one thing.|没听出任务。告诉我一件事。
Got it.|记下了。
Start here.|从这里开始。
Start with this.|先做这个。
Got it. Start here.|记下了。从这里开始。
Got it. Start with this.|记下了。先做这个。
Added|已添加
Added.|已添加。
Added to your list.|已加到清单。
Already on your list.|清单里已经有了。
Type a few words first.|先输入几个字。
Listening for more|继续听着
Talk instead|改用语音
Stop listening|停止聆听
Your list is empty.|清单是空的。
Anything else?|还有别的吗？
Say it or type it. I’ll list it.|说出来或打字，我来列清单。
Type it, or use your keyboard’s microphone. I’ll list it.|打字，或用键盘上的麦克风。我来列清单。
The microphone isn’t available. You can type it here instead.|麦克风用不了，可以在这里打字。
Recording didn’t work on this phone. You can type it here instead.|这部手机录音失败，可以在这里打字。
Too short. Try again, or type it.|太短了。再试一次，或者打字。
Ready|准备好了
Your list|你的清单
What else?|还有什么？
Go|开始
Say what needs doing.|说出要做的事。
Writing your list…|正在整理清单…
Writing your list.|正在整理清单。
Didn’t catch that. Type it here instead.|没听清，请在这里打字。
Got it. Your first step is ready.|记下了。第一步准备好了。
Nothing new. Start when ready.|没有新内容。准备好就开始。
Back on your list.|已放回清单。
Talk again, or type it.|再说一次，或者打字。
No more talking today. You can still type.|今天的语音次数用完了，仍然可以打字。
The steps you do show up here.|做过的步骤会显示在这里。
before 11:00|11:00 之前
between 11:00 and 17:00|11:00 到 17:00 之间
after 17:00|17:00 之后
A fresh week|全新的一周
Counted.|记上了。
draft kept|草稿已保存
Nothing on your list to move.|清单里没有可以改期的事。
I don’t see that on your list.|清单里没找到这个。
Due today|今天到期
Due tomorrow|明天到期
Was due yesterday|昨天就该做了
Every day|每天
Every weekday|每个工作日
Every week|每周
Every month|每月
Every year|每年
Reminder|提醒
This won’t ring yet. Turn on reminders.|这样还不会响。请开启提醒。
This won’t ring yet. Sign in, then turn on reminders.|这样还不会响。请先登录，再开启提醒。
This won’t ring in the browser. For real reminders, tap Share, then Add to Home Screen. Open Atlas there and sign in.|在浏览器里不会响。想要真正的提醒：点“分享”，再点“添加到主屏幕”，从主屏幕打开 Atlas 并登录。
This won’t ring here: this browser can’t get reminders. Use Atlas on your phone, from its Home Screen.|这里不会响：这个浏览器收不到提醒。请在手机上从主屏幕打开 Atlas。
This won’t ring: notifications are off for Atlas. Switch them on in your phone’s Settings, under Notifications.|不会响：Atlas 的通知已关闭。请在手机“设置”的“通知”里打开。
Today.|今天。
That one’s done.|那件已经做完了。
Tell me what’s next.|告诉我接下来做什么。
“Hey Atlas” opens talking|说“Hey Atlas”开始对话
Say it while Atlas is open and he starts listening. Your phone’s speech service hears what’s said nearby.|打开 Atlas 时说一声，他就开始听。附近说的话会经过手机的语音服务。
This browser can’t listen for “Hey Atlas”. It may work in Safari.|这个浏览器没法监听“Hey Atlas”。在 Safari 里也许可以。
Atlas couldn’t listen here. Allow the microphone, or try it in Safari.|这里没法监听。请允许使用麦克风，或在 Safari 里试试。
Good morning.|早上好。
Good afternoon.|下午好。
Good evening.|晚上好。
Hello.|你好。
step done this week|步（本周完成）
steps done this week|步（本周完成）
step done this week.|步（本周完成）。
`;

const words = new Map();
for (const line of `${WORDS}\n${STEPS}`.split('\n')) {
  const at = line.indexOf('|');
  if (at > 0) words.set(line.slice(0, at), line.slice(at + 1));
}
// A step is also quoted inside a sentence, where it starts small.
const small = new Map([...words].map(([english, chinese]) => [english.toLowerCase().replace(/[.]$/, ''), chinese.replace(/。$/, '')]));

// Sentences with a name, a number or a time in them. {1} is put in as it is; {~1} is translated first.
const PATTERNS = [
  [/^Step (\d+) of (\d+)$/, '第 {1} 步，共 {2} 步'],
  [/^Step (\d+)$/, '第 {1} 步'],
  [/^Screen (\d) of 3$/, '第 {1} 屏，共 3 屏'],
  [/^about (\d+) min$/, '约 {1} 分钟'],
  [/^(\d+) min$/, '{1} 分钟'],
  [/^(\d+) h (\d+) min$/, '{1} 小时 {2} 分钟'],
  [/^(\d+) h$/, '{1} 小时'],
  [/^(\d+) min on the timer$/, '计时 {1} 分钟'],
  [/^(.+) on the timer$/, '计时 {~1}'],
  [/^(\d+) minutes? left$/, '还剩 {1} 分钟'],
  [/^Start (\d+) minutes$/, '开始 {1} 分钟'],
  [/^Start (\d+)-minute timer$/, '开始 {1} 分钟计时'],
  [/^Timer started\. (\d+) minutes\.$/, '开始计时，{1} 分钟。'],
  [/^Back to the timer, (.+) left(, paused)?$/, '回到计时器，还剩 {~1}'],
  [/^(\d+) more today$/, '今天还有 {1} 项'],
  [/^(\d+) more today\. (.+) at (\d{1,2}:\d\d)$/, '今天还有 {1} 项。{3} {2}'],
  [/^(\d+) more on your list\.$/, '清单里还有 {1} 项。'],
  [/^(\d+) of (\d+) done$/, '已完成 {1}/{2}'],
  [/^Done\. (\d+) of (\d+)$/, '完成。{1}/{2}'],
  [/^(\d+) days in a row$/, '连续 {1} 天'],
  [/^(\d+) days in a row\. Your week$/, '连续 {1} 天。本周'],
  [/^(\d+) days with progress(?:, longest run (\d+))?\.?$/, '有进展 {1} 天'],
  [/^(\d+) steps? done$/, '完成 {1} 步'],
  [/^(\d+) steps?$/, '{1} 步'],
  [/^(\d+) steps? left$/, '还剩 {1} 步'],
  [/^(\d+) steps? done this week$/, '本周完成 {1} 步'],
  [/^Next\. (\d+) steps? done\.$/, '继续。已完成 {1} 步。'],
  [/^Steps done each day this week: (.+)\.$/, '本周每天完成的步数：{1}。'],
  [/^(\d+) tasks? finished$/, '完成 {1} 个任务'],
  [/^(\d+) more steps? than last week$/, '比上周多 {1} 步'],
  [/^Most of your steps happen (.+)\.$/, '你大多在{~1}行动。'],
  [/^(\d+) deleted\.$/, '已删除 {1} 项。'],
  [/^Got (\d+)\.$/, '记下了 {1} 项。'],
  [/^Got (\d+)\. Start with (.+)\.$/, '记下了 {1} 项。先做：{~2}。'],
  [/^Got (\d+)\. Start here\.$/, '记下了 {1} 项。从这里开始。'],
  [/^Got (\d+)\. Start with this\.$/, '记下了 {1} 项。先做这个。'],
  [/^Added (\d+)\.$/, '添加了 {1} 项。'],
  [/^Added (\d+) to your list\.$/, '清单里添加了 {1} 项。'],
  [/^Added for (.+)\.$/, '已添加，{~1}。'],
  [/^Moved (\d+) to (.+)\.$/, '已把 {1} 项改到{~2}。'],
  [/^Deleted (.+)\.$/, '已删除：{1}。'],
  [/^Removed (.+)\.$/, '已移除：{1}。'],
  [/^Removed: (.+)$/, '已移除：{1}'],
  [/^Remove: (.+)$/, '移除：{1}'],
  [/^Delete: (.+)$/, '删除：{1}'],
  [/^Mark done: (.+)$/, '标记完成：{~1}'],
  [/^Done: (.+?)\.?$/, '完成：{~1}'],
  [/^Moved: (.+)$/, '已改期：{1}'],
  [/^Moved (.+)\.$/, '已改期：{1}。'],
  [/^Updated (.+)\.$/, '已更新：{1}。'],
  [/^Changed: (.+)$/, '已修改：{1}'],
  [/^Now: (.+)$/, '现在：{~1}'],
  [/^First: (.+)$/, '第一步：{~1}'],
  [/^Step: (.+)$/, '步骤：{~1}'],
  [/^Next step: (.+)$/, '下一步：{~1}'],
  [/^Next: (.+), (today|tomorrow|[^,]+)\.$/, '接下来：{~1}（{~2}）。'],
  [/^Next: (.+)$/, '下一步：{~1}'],
  [/^Back to: (.+?)\.?$/, '回到：{~1}'],
  [/^Smaller step: (.+?)\.?$/, '更小的一步：{~1}'],
  [/^Start with (.+)\.$/, '先做：{~1}。'],
  [/^Check for a reply: (.+)$/, '查看回复：{1}'],
  [/^Reminder: (.+)$/, '提醒：{~1}'],
  [/^Reminder (.+)\.$/, '提醒时间：{~1}。'],
  [/^Noted for (.+), won’t ring$/, '记在{~1}，不会响'],
  [/^Noted for (.+)\. Reminders are off\.$/, '记在{~1}。提醒目前关闭。'],
  [/^Noted for (.+)\. It won’t ring yet\.$/, '记在{~1}。现在还不会响。'],
  [/^Noted for (.+)\.$/, '记在{~1}。'],
  [/^Also today: (.+) at (\d{1,2}:\d\d(?: ?[AP]M)?)\.$/, '今天还有：{2} {1}。'],
  [/^Also today: (.+?)\.?$/, '今天还有：{1}。'],
  [/^(.+) at (\d{1,2}:\d\d(?: ?[AP]M)?)\.$/, '{1}，{2}。'],
  [/^Nothing until (.+)\.$/, '{~1}之前没有事。'],
  [/^It’s back (.+)\.$/, '{~1}恢复。'],
  [/^Signed in as (.+)\. Waiting for a connection\.$/, '已登录：{1}。等待网络。'],
  [/^Signed in as (.+)\. Syncing isn’t working right now\.$/, '已登录：{1}。暂时无法同步。'],
  [/^Signed in as (.+)\.$/, '已登录：{1}。'],
  [/^Synced (\d+) min ago$/, '{1} 分钟前已同步'],
  [/^Version (\d+)$/, '版本 {1}'],
  [/^Due (.+)$/, '{~1}到期'],
  [/^Was due (.+)$/, '原定{~1}'],
  [/^Every (.+)$/, '每{~1}'],
  [/^Finished (.+)$/, '完成于{~1}'],
  [/^(today|Today) (\d{1,2}:\d\d.*)$/, '今天 {2}'],
  [/^(tomorrow|Tomorrow) (\d{1,2}:\d\d.*)$/, '明天 {2}'],
];

const known = (key) => words.get(key) ?? small.get(key.toLowerCase().replace(/[.]$/, ''));

function find(key, depth = 0) {
  const straight = words.get(key);
  if (straight !== undefined) return straight;
  if (depth > 3) return null;
  for (const [pattern, made] of PATTERNS) {
    const found = pattern.exec(key);
    if (!found) continue;
    return made.replace(/\{(~?)(\d)\}/g, (all, deeper, n) => {
      const part = found[n] ?? '';
      return deeper ? find(part, depth + 1) ?? known(part) ?? part : part;
    });
  }
  // Two or more known sentences put together.
  const parts = key.match(/[^.?]+[.?]+(?=\s|$)|[^.?]+$/g);
  if (parts?.length > 1) {
    const each = parts.map((part) => find(part.trim(), depth + 1));
    if (each.every((part) => part !== null)) return each.join('');
  }
  return null;
}

export function zh(text) {
  const key = text.replace(/\s+/g, ' ').trim();
  if (key !== '.' && !/[A-Za-z]/.test(key)) return text;
  const found = find(key);
  return found === null ? text : text.match(/^\s*/)[0] + found + text.match(/\s*$/)[0];
}

const SAID_IN = ['placeholder', 'aria-label', 'title'];
const LEFT_ALONE = 'textarea, script, style, svg';

function attributes(node) {
  for (const name of SAID_IN) {
    const value = node.getAttribute(name);
    const next = value && zh(value);
    if (next && next !== value) node.setAttribute(name, next);
  }
}

function over(node) {
  if (node.nodeType === Node.TEXT_NODE) {
    if (node.parentElement?.closest(LEFT_ALONE)) return;
    const next = zh(node.data);
    if (next !== node.data) node.data = next;
  } else if (node.nodeType === Node.ELEMENT_NODE) {
    attributes(node);
    if (!node.matches(LEFT_ALONE)) node.childNodes.forEach(over);
  }
}

export function start() {
  document.documentElement.lang = 'zh-Hans';
  document.title = zh(document.title);
  over(document.body);
  new MutationObserver((changes) => {
    for (const change of changes) {
      if (change.type === 'childList') change.addedNodes.forEach(over);
      else if (change.type === 'characterData') over(change.target);
      else attributes(change.target);
    }
  }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: SAID_IN });
  useWords(zh);
}
