// 天眼查备案信息抓取器 - 弹窗脚本
document.addEventListener('DOMContentLoaded', function() {
    var statusText = document.getElementById('status-text');
    var scrapeCurrentBtn = document.getElementById('scrape-current');
    var scrapePageOnlyBtn = document.getElementById('scrape-page-only');
    var goNextPageBtn = document.getElementById('go-next-page');
    var clearDataBtn = document.getElementById('clear-data');
    var dataPreview = document.getElementById('data-preview');
    var dataCount = document.getElementById('data-count');
    var dataBody = document.getElementById('data-body');
    var exportCsvBtn = document.getElementById('export-csv');
    var exportJsonBtn = document.getElementById('export-json');

    var currentData = [];
    var pageOnlyData = [];

    // 从storage恢复已采集数据
    chrome.storage.local.get('scrapedData', function(result) {
        if (result.scrapedData && result.scrapedData.length > 0) {
            currentData = result.scrapedData;
            showDataPreview(currentData);
            statusText.textContent = '✅ 已恢复 ' + currentData.length + ' 条历史数据，可继续采集';
            clearDataBtn.disabled = false;
        }
    });

    // 检测当前页面
    async function detectPage() {
        try {
            var [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
            
            if (tab.url && tab.url.includes('beian.tianyancha.com')) {
                statusText.textContent = '✅ 已检测到天眼查备案页面，请点击抓取';
                scrapeCurrentBtn.disabled = false;
                scrapePageOnlyBtn.disabled = false;
                goNextPageBtn.disabled = false;
                clearDataBtn.disabled = currentData.length === 0;
            } else {
                statusText.textContent = '⚠️ 请在天眼查备案页面使用此插件';
                scrapeCurrentBtn.disabled = true;
                scrapePageOnlyBtn.disabled = true;
            }
        } catch (error) {
            statusText.textContent = '❌ 检测页面失败';
        }
    }

    // 抓取本页并累加，然后自动翻页
    scrapeCurrentBtn.addEventListener('click', async function() {
        scrapeCurrentBtn.disabled = true;
        scrapeCurrentBtn.innerHTML = '<span class="btn-icon">⏳</span>抓取中...';
        
        try {
            var [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
            
            // 第一步：抓取当前页数据
            chrome.tabs.sendMessage(tab.id, { action: 'scrape' }, function(response) {
                if (chrome.runtime.lastError) {
                    statusText.textContent = '❌ 通信失败，请刷新页面后重试';
                    scrapeCurrentBtn.disabled = false;
                    scrapeCurrentBtn.innerHTML = '<span class="btn-icon">📋</span>抓取本页并累加';
                    return;
                }

                if (response && response.success && response.data && response.data.length > 0) {
                    // 用备案号+域名去重
                    var existingKeys = {};
                    for (var i = 0; i < currentData.length; i++) {
                        existingKeys[currentData[i].filingNumber + '|' + currentData[i].domain] = true;
                    }
                    var newCount = 0;
                    for (var j = 0; j < response.data.length; j++) {
                        var key = response.data[j].filingNumber + '|' + response.data[j].domain;
                        if (!existingKeys[key]) {
                            currentData.push(response.data[j]);
                            existingKeys[key] = true;
                            newCount++;
                        }
                    }

                    // 保存到storage
                    chrome.storage.local.set({ scrapedData: currentData });
                    showDataPreview(currentData);
                    clearDataBtn.disabled = false;
                    // 第二步：用返回的nextUrl直接跳转
                    if (response.nextUrl) {
                        statusText.textContent = '✅ 本页新增 ' + newCount + ' 条，累计 ' + currentData.length + ' 条，正在翻页...';
                        setTimeout(function() {
                            chrome.tabs.update(tab.id, { url: response.nextUrl });
                        }, 500);
                    } else {
                        statusText.textContent = '✅ 本页新增 ' + newCount + ' 条，累计 ' + currentData.length + ' 条，已是最后一页';
                        scrapeCurrentBtn.disabled = false;
                        scrapeCurrentBtn.innerHTML = '<span class="btn-icon">📋</span>抓取本页并累加';
                    }
                } else if (response && response.data && response.data.length === 0) {
                    statusText.textContent = '⚠️ 本页未找到备案数据';
                    scrapeCurrentBtn.disabled = false;
                    scrapeCurrentBtn.innerHTML = '<span class="btn-icon">📋</span>抓取本页并累加';
                } else {
                    statusText.textContent = '❌ 抓取失败: ' + (response && response.error ? response.error : '未知错误');
                    scrapeCurrentBtn.disabled = false;
                    scrapeCurrentBtn.innerHTML = '<span class="btn-icon">📋</span>抓取本页并累加';
                }
            });
        } catch (error) {
            statusText.textContent = '❌ 抓取失败: ' + error.message;
            scrapeCurrentBtn.disabled = false;
            scrapeCurrentBtn.innerHTML = '<span class="btn-icon">📋</span>抓取本页并累加';
        }
    });

    // 下一页按钮
    goNextPageBtn.addEventListener('click', async function() {
        try {
            var [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
            
            chrome.tabs.sendMessage(tab.id, { action: 'scrape' }, function(response) {
                if (chrome.runtime.lastError) {
                    // 通信失败，尝试用URL构造
                    var nextUrl = constructNextUrl(tab.url);
                    if (nextUrl) {
                        chrome.tabs.update(tab.id, { url: nextUrl });
                    } else {
                        statusText.textContent = '❌ 无法获取下一页链接';
                    }
                    return;
                }
                if (response && response.nextUrl) {
                    chrome.tabs.update(tab.id, { url: response.nextUrl });
                } else {
                    // 尝试自己构造
                    var url = constructNextUrl(tab.url);
                    if (url) {
                        chrome.tabs.update(tab.id, { url: url });
                    } else {
                        statusText.textContent = '❌ 已是最后一页或无法获取下一页';
                    }
                }
            });
        } catch (error) {
            statusText.textContent = '❌ 翻页失败: ' + error.message;
        }
    });

    // 根据URL构造下一页地址
    function constructNextUrl(currentUrl) {
        var pageMatch = currentUrl.match(/\/p(\d+)$/);
        if (pageMatch) {
            var nextPage = parseInt(pageMatch[1]) + 1;
            return currentUrl.replace(/\/p\d+$/, '/p' + nextPage);
        } else if (currentUrl.indexOf('/search/') !== -1) {
            return currentUrl.replace(/\/$/, '') + '/p2';
        }
        return null;
    }

    // 清除已采集数据
    clearDataBtn.addEventListener('click', function() {
        if (confirm('确定清除所有已采集的数据吗？')) {
            currentData = [];
            chrome.storage.local.remove('scrapedData');
            dataPreview.style.display = 'none';
            dataBody.innerHTML = '';
            clearDataBtn.disabled = true;
            statusText.textContent = '✅ 数据已清除，请重新采集';
        }
    });

    // 显示数据预览
    function showDataPreview(data) {
        if (data.length === 0) {
            dataPreview.style.display = 'none';
            return;
        }

        dataPreview.style.display = 'block';
        dataCount.textContent = data.length + ' 条记录';
        
        var html = '';
        for (var i = 0; i < data.length; i++) {
            var item = data[i];
            html += '<tr>' +
                '<td>' + escapeHtml(item.index) + '</td>' +
                '<td>' + escapeHtml(item.filingNumber) + '</td>' +
                '<td title="' + escapeHtml(item.organization) + '">' + truncateText(item.organization, 18) + '</td>' +
                '<td>' + escapeHtml(item.domain) + '</td>' +
                '<td>' + escapeHtml(item.reviewDate) + '</td>' +
                '</tr>';
        }
        dataBody.innerHTML = html;
    }

    // 仅抓取本页（显示导出面板）
    scrapePageOnlyBtn.addEventListener('click', async function() {
        scrapePageOnlyBtn.disabled = true;
        scrapePageOnlyBtn.innerHTML = '<span class="btn-icon">⏳</span>抓取中...';
        
        try {
            var [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
            
            chrome.tabs.sendMessage(tab.id, { action: 'scrape' }, function(response) {
                if (chrome.runtime.lastError) {
                    statusText.textContent = '❌ 通信失败，请刷新页面后重试';
                    scrapePageOnlyBtn.disabled = false;
                    scrapePageOnlyBtn.innerHTML = '<span class="btn-icon">📄</span>仅抓取本页';
                    return;
                }

                if (response && response.success && response.data && response.data.length > 0) {
                    pageOnlyData = response.data;
                    statusText.textContent = '✅ 本页抓取到 ' + pageOnlyData.length + ' 条数据';
                    showPageExportPanel(pageOnlyData);
                } else {
                    statusText.textContent = '⚠️ 本页未找到备案数据';
                }
                scrapePageOnlyBtn.disabled = false;
                scrapePageOnlyBtn.innerHTML = '<span class="btn-icon">📄</span>仅抓取本页';
            });
        } catch (error) {
            statusText.textContent = '❌ 抓取失败: ' + error.message;
            scrapePageOnlyBtn.disabled = false;
            scrapePageOnlyBtn.innerHTML = '<span class="btn-icon">📄</span>仅抓取本页';
        }
    });

    // 显示本页导出面板
    function showPageExportPanel(data) {
        var oldPanel = document.getElementById('page-export-panel');
        if (oldPanel) oldPanel.remove();

        var panel = document.createElement('div');
        panel.id = 'page-export-panel';
        panel.className = 'page-export-panel';
        panel.innerHTML = '<div class="page-export-header">' +
            '<span>📄 本页数据 <strong>' + data.length + '</strong> 条</span>' +
            '<span class="page-export-close" id="page-export-close">✕</span>' +
            '</div>' +
            '<div class="page-export-buttons">' +
            '<button class="btn btn-export-page-csv" id="page-export-csv"><span class="btn-icon">📥</span> 导出CSV</button>' +
            '<button class="btn btn-export-page-json" id="page-export-json"><span class="btn-icon">📁</span> 导出JSON</button>' +
            '</div>';

        var actionButtons = document.querySelector('.action-buttons');
        actionButtons.after(panel);

        document.getElementById('page-export-close').addEventListener('click', function() {
            panel.remove();
        });
        document.getElementById('page-export-csv').addEventListener('click', function() {
            exportToCSV(data);
            panel.remove();
        });
        document.getElementById('page-export-json').addEventListener('click', function() {
            exportToJSON(data);
            panel.remove();
        });
    }

    // 导出CSV按钮
    exportCsvBtn.addEventListener('click', function() {
        if (currentData.length === 0) {
            alert('没有数据可导出');
            return;
        }
        exportToCSV(currentData);
    });

    // 导出JSON按钮
    exportJsonBtn.addEventListener('click', function() {
        if (currentData.length === 0) {
            alert('没有数据可导出');
            return;
        }
        exportToJSON(currentData);
    });

    // 导出为CSV
    function exportToCSV(data) {
        var headers = ['序号', '备案号', '主办单位', '网站名称', '域名', '审核时间'];
        var rows = [headers.join(',')];
        for (var i = 0; i < data.length; i++) {
            var item = data[i];
            rows.push([
                '"' + item.index + '"',
                '"' + item.filingNumber + '"',
                '"' + (item.organization || '').replace(/"/g, '""') + '"',
                '"' + (item.websiteName || '').replace(/"/g, '""') + '"',
                '"' + item.domain + '"',
                '"' + item.reviewDate + '"'
            ].join(','));
        }
        var csvContent = rows.join('\n');
        var blob = new Blob(['\ufeff' + csvContent], { type: 'text/csv;charset=utf-8;' });
        downloadFile(blob, '备案信息_' + getTimestamp() + '.csv');
        statusText.textContent = '✅ 已导出 ' + data.length + ' 条数据到CSV';
    }

    // 导出为JSON
    function exportToJSON(data) {
        var jsonData = [];
        for (var i = 0; i < data.length; i++) {
            jsonData.push({
                '序号': data[i].index,
                '备案号': data[i].filingNumber,
                '主办单位': data[i].organization,
                '网站名称': data[i].websiteName,
                '域名': data[i].domain,
                '审核时间': data[i].reviewDate
            });
        }
        var blob = new Blob([JSON.stringify(jsonData, null, 2)], { type: 'application/json;charset=utf-8;' });
        downloadFile(blob, '备案信息_' + getTimestamp() + '.json');
        statusText.textContent = '✅ 已导出 ' + data.length + ' 条数据到JSON';
    }

    // 下载文件
    function downloadFile(blob, filename) {
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
    }

    // 获取时间戳
    function getTimestamp() {
        var d = new Date();
        return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2) + '_' +
            ('0' + d.getHours()).slice(-2) + '-' + ('0' + d.getMinutes()).slice(-2) + '-' + ('0' + d.getSeconds()).slice(-2);
    }

    // HTML转义
    function escapeHtml(text) {
        if (!text) return '';
        var div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    // 截断文本
    function truncateText(text, maxLength) {
        if (!text) return '';
        if (text.length <= maxLength) return escapeHtml(text);
        return escapeHtml(text.substring(0, maxLength)) + '...';
    }

    // 初始化
    detectPage();
});