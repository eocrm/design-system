import { BrowserRouter, Routes, Route, Navigate } from 'react-router';
import { AppShell } from './layout/AppShell';
import { MockupsIndex } from './pages/mockups/MockupsIndex';
import { Audit } from './pages/mockups/Audit/Audit';
import { Dashboard } from './pages/mockups/Dashboard/Dashboard';
import { Deals } from './pages/mockups/Deals/Deals';
import { Contacts } from './pages/mockups/Contacts/Contacts';
import { ContactDetail } from './pages/mockups/ContactDetail/ContactDetail';
import { Members } from './pages/mockups/Members/Members';
import { MemberProfile } from './pages/mockups/MemberProfile/MemberProfile';
import { Tenants } from './pages/mockups/Tenants/Tenants';
import { TenantDetail } from './pages/mockups/Tenants/TenantDetail';
import { Settings } from './pages/mockups/Settings/Settings';
import { CustomFields } from './pages/mockups/CustomFields/CustomFields';
import { Roles } from './pages/mockups/Roles/Roles';
import { Login } from './pages/mockups/Login/Login';
import { Docs } from './pages/mockups/Docs/Docs';
import { NotFound } from './pages/mockups/NotFound/NotFound';
import { NotFoundStandalone } from './pages/mockups/NotFound/NotFoundStandalone';
import { AppError } from './pages/mockups/AppError/AppError';
import { AppErrorStandalone } from './pages/mockups/AppError/AppErrorStandalone';
import { ComponentsIndex } from './pages/components/ComponentsIndex';
import { OverviewPage } from './pages/Overview/OverviewPage';
import { TokensPage } from './pages/Tokens/TokensPage';
import { ArchitecturePage } from './pages/Architecture/ArchitecturePage';
import { AccordionDemo } from './pages/components/AccordionDemo';
import { AlertDemo } from './pages/components/AlertDemo';
import { BannerDemo } from './pages/components/BannerDemo';
import { BreadcrumbDemo } from './pages/components/BreadcrumbDemo';
import { ButtonDemo } from './pages/components/ButtonDemo';
import { SocialButtonDemo } from './pages/components/SocialButtonDemo';
import { ButtonGroupDemo } from './pages/components/ButtonGroupDemo';
import { DatePickersDemo } from './pages/components/DatePickersDemo';
import { InputDemo } from './pages/components/InputDemo';
import { LiquidEditorDemo } from './pages/components/LiquidEditorDemo';
import { KanbanDemo } from './pages/components/KanbanDemo';
import { KbdDemo } from './pages/components/KbdDemo';
import { ScreenOnlyDemo } from './pages/components/ScreenOnlyDemo';
import { VisuallyHiddenDemo } from './pages/components/VisuallyHiddenDemo';
import { LiveRegionDemo } from './pages/components/LiveRegionDemo';
import { OtpInputDemo } from './pages/components/OtpInputDemo';
import { PasswordInputDemo } from './pages/components/PasswordInputDemo';
import { PasswordStrengthMeterDemo } from './pages/components/PasswordStrengthMeterDemo';
import { PhoneInputDemo } from './pages/components/PhoneInputDemo';
import { MoneyInputDemo } from './pages/components/MoneyInputDemo';
import { NumberFieldDemo } from './pages/components/NumberFieldDemo';
import { CurrencySelectDemo } from './pages/components/CurrencySelectDemo';
import { PaginationDemo } from './pages/components/PaginationDemo';
import { ProgressDemo } from './pages/components/ProgressDemo';
import { QrCodeDemo } from './pages/components/QrCodeDemo';
import { CircularProgressDemo } from './pages/components/CircularProgressDemo';
import { SelectDemo } from './pages/components/SelectDemo';
import { SettingRowDemo } from './pages/components/SettingRowDemo';
import { SkeletonDemo } from './pages/components/SkeletonDemo';
import { SliderDemo } from './pages/components/SliderDemo';
import { SortableDemo } from './pages/components/SortableDemo';
import { SortableGroupDemo } from './pages/components/SortableGroupDemo';
import { PillMenuDemo } from './pages/components/PillMenuDemo';
import { RelativeDateInputDemo } from './pages/components/RelativeDateInputDemo';
import { SwitchDemo } from './pages/components/SwitchDemo';
import { TableDemo } from './pages/components/TableDemo';
import { TextareaDemo } from './pages/components/TextareaDemo';
import { TimeFieldDemo } from './pages/components/TimeFieldDemo';
import { DateStripDemo } from './pages/components/DateStripDemo';
import { SlotGridDemo } from './pages/components/SlotGridDemo';
import { CardDemo } from './pages/components/CardDemo';
import { CodeDemo } from './pages/components/CodeDemo';
import { CodeBlockDemo } from './pages/components/CodeBlockDemo';
import { CodeInputDemo } from './pages/components/CodeInputDemo';
import { DiffViewDemo } from './pages/components/DiffViewDemo';
import { HighlightedTextDemo } from './pages/components/HighlightedTextDemo';
import { TextDemo } from './pages/components/TextDemo';
import { RichTextDemo } from './pages/components/RichTextDemo';
import { RichTextEditorDemo } from './pages/components/RichTextEditorDemo';
import { TitleDemo } from './pages/components/TitleDemo';
import { TimelineDemo } from './pages/components/TimelineDemo';
import { StagePathDemo } from './pages/components/StagePathDemo';
import { WidgetPreviewDemo } from './pages/components/WidgetPreviewDemo';
import { CatalogPickerDemo } from './pages/components/CatalogPickerDemo';
import { DashboardWidgetDemo } from './pages/components/DashboardWidgetDemo';
import { StatGroupDemo } from './pages/components/StatGroupDemo';
import { ChartDemo } from './pages/components/ChartDemo';
import { FunnelChartDemo } from './pages/components/FunnelChartDemo';
import { DonutChartDemo } from './pages/components/DonutChartDemo';
import { ChartSyncDemo } from './pages/components/ChartSyncDemo';
import { LaneChartDemo } from './pages/components/LaneChartDemo';
import { ScatterChartDemo } from './pages/components/ScatterChartDemo';
import { HeatmapDemo } from './pages/components/HeatmapDemo';
import { SparklineDemo } from './pages/components/SparklineDemo';
import { TreeViewDemo } from './pages/components/TreeViewDemo';
import { ThreadDemo } from './pages/components/ThreadDemo';
import { CheckboxDemo } from './pages/components/CheckboxDemo';
import { FieldDemo } from './pages/components/FieldDemo';
import { FormRowDemo } from './pages/components/FormRowDemo';
import { FormSectionDemo } from './pages/components/FormSectionDemo';
import { ColorPickerDemo } from './pages/components/ColorPickerDemo';
import { IconPickerDemo } from './pages/components/IconPickerDemo';
import { StackDemo } from './pages/components/StackDemo';
import { ClusterDemo } from './pages/components/ClusterDemo';
import { AvatarDemo } from './pages/components/AvatarDemo';
import { BadgeDemo } from './pages/components/BadgeDemo';
import { EntityChipDemo } from './pages/components/EntityChipDemo';
import { DotDemo } from './pages/components/DotDemo';
import { BrandIconDemo } from './pages/components/BrandIconDemo';
import { LogoDemo } from './pages/components/LogoDemo';
import { TableOfContentsDemo } from './pages/components/TableOfContentsDemo';
import { TabsDemo } from './pages/components/TabsDemo';
import { TabNavDemo } from './pages/components/TabNavDemo';
import { DropdownMenuDemo } from './pages/components/DropdownMenuDemo';
import { TooltipDemo } from './pages/components/TooltipDemo';
import { ModalDemo } from './pages/components/ModalDemo';
import { LightboxDemo } from './pages/components/LightboxDemo';
import { OptionsPickerDemo } from './pages/components/OptionsPickerDemo';
import { EmojiPickerDemo } from './pages/components/EmojiPickerDemo';
import { PageDemo } from './pages/components/PageDemo';
import { PaletteDemo } from './pages/components/PaletteDemo';
import { PageHeaderDemo } from './pages/components/PageHeaderDemo';
import { PopoverDemo } from './pages/components/PopoverDemo';
import { TourDemo } from './pages/components/TourDemo';
import { RadioDemo } from './pages/components/RadioDemo';
import { CalendarDemo } from './pages/components/CalendarDemo';
import { ConfirmationPopoverDemo } from './pages/components/ConfirmationPopoverDemo';
import { AppLayoutDemo } from './pages/components/AppLayoutDemo';
import { ConstrainDemo } from './pages/components/ConstrainDemo';
import { IndentDemo } from './pages/components/IndentDemo';
import { DataTableDemo } from './pages/components/DataTableDemo';
import { DefinitionListDemo } from './pages/components/DefinitionListDemo';
import { ListDemo } from './pages/components/ListDemo';
import { EmptyStateDemo } from './pages/components/EmptyStateDemo';
import { ErrorStateDemo } from './pages/components/ErrorStateDemo';
import { ScreenDemo } from './pages/components/ScreenDemo';
import { FileUploadDemo } from './pages/components/FileUploadDemo';
import { FilterChipDemo } from './pages/components/FilterChipDemo';
import { FlowCanvasDemo } from './pages/components/FlowCanvasDemo';
import { DashboardCanvasDemo } from './pages/components/DashboardCanvasDemo';
import { PersonDisplayDemo } from './pages/components/PersonDisplayDemo';
import { DateTileDemo } from './pages/components/DateTileDemo';
import { IconTileDemo } from './pages/components/IconTileDemo';
import { ImageDemo } from './pages/components/ImageDemo';
import { MediaTileDemo } from './pages/components/MediaTileDemo';
import { ImageCropDemo } from './pages/components/ImageCropDemo';
import { DividerDemo } from './pages/components/DividerDemo';
import { DrawerDemo } from './pages/components/DrawerDemo';
import { GridDemo } from './pages/components/GridDemo';
import { SplitDemo } from './pages/components/SplitDemo';
import { ToolWindowsDemo } from './pages/components/ToolWindowsDemo';
import { StickyDemo } from './pages/components/StickyDemo';
import { ScrollAreaDemo } from './pages/components/ScrollAreaDemo';
import { MasonryDemo } from './pages/components/MasonryDemo';
import { LinkDemo } from './pages/components/LinkDemo';
import { LinkCardDemo } from './pages/components/LinkCardDemo';
import { RailDemo } from './pages/components/RailDemo';
import { ChatBubbleDemo } from './pages/components/ChatBubbleDemo';
import { ChatLauncherDemo } from './pages/components/ChatLauncherDemo';
import { ToastDemo } from './pages/components/ToastDemo';
import { HighlightDemo } from './pages/components/HighlightDemo';
import { TopBarDemo } from './pages/components/TopBarDemo';
import { AppProvider } from '@eocrm/design-system';

export default function App() {
  return (
    <AppProvider locale="en" intlLocale="en-US" toast={{ position: 'bottom-right' }}>
      <BrowserRouter basename={import.meta.env.BASE_URL}>
        <AppShell>
          <Routes>
            <Route path="/" element={<Navigate to="/mockups" replace />} />

            <Route path="/mockups" element={<MockupsIndex />} />
            <Route path="/mockups/dashboard" element={<Dashboard />} />
            <Route path="/mockups/deals" element={<Deals />} />
            <Route path="/mockups/contacts" element={<Contacts />} />
            <Route path="/mockups/contacts/:id" element={<ContactDetail />} />
            <Route path="/mockups/members" element={<Members />} />
            <Route path="/mockups/members/:id" element={<MemberProfile />} />
            <Route path="/mockups/tenants" element={<Tenants />} />
            <Route path="/mockups/tenants/:slug" element={<TenantDetail />} />
            <Route path="/mockups/system-settings" element={<Settings />} />
            <Route path="/mockups/custom-fields" element={<CustomFields />} />
            <Route path="/mockups/roles" element={<Roles />} />
            <Route path="/mockups/audit" element={<Audit />} />
            <Route path="/mockups/login" element={<Login />} />
            <Route path="/mockups/docs/*" element={<Docs />} />
            <Route path="/mockups/404" element={<NotFound />} />
            <Route path="/mockups/404-standalone" element={<NotFoundStandalone />} />
            <Route path="/mockups/error" element={<AppError />} />
            <Route path="/mockups/error-standalone" element={<AppErrorStandalone />} />

            <Route path="/components" element={<OverviewPage />} />
            <Route path="/components/all" element={<ComponentsIndex />} />
            <Route path="/components/tokens" element={<TokensPage />} />
            <Route path="/components/architecture" element={<ArchitecturePage />} />
            <Route path="/components/accordion" element={<AccordionDemo />} />
            <Route path="/components/alert" element={<AlertDemo />} />
            <Route path="/components/banner" element={<BannerDemo />} />
            <Route path="/components/breadcrumb" element={<BreadcrumbDemo />} />
            <Route path="/components/button" element={<ButtonDemo />} />
            <Route path="/components/social-button" element={<SocialButtonDemo />} />
            <Route path="/components/button-group" element={<ButtonGroupDemo />} />
            <Route path="/components/datepickers" element={<DatePickersDemo />} />
            <Route path="/components/relative-date-input" element={<RelativeDateInputDemo />} />
            <Route path="/components/input" element={<InputDemo />} />
            <Route path="/components/liquid-editor" element={<LiquidEditorDemo />} />
            <Route path="/components/kanban" element={<KanbanDemo />} />
            <Route path="/components/kbd" element={<KbdDemo />} />
            <Route path="/components/screen-only" element={<ScreenOnlyDemo />} />
            <Route path="/components/visually-hidden" element={<VisuallyHiddenDemo />} />
            <Route path="/components/live-region" element={<LiveRegionDemo />} />
            <Route path="/components/pagination" element={<PaginationDemo />} />
            <Route path="/components/person-display" element={<PersonDisplayDemo />} />
            <Route path="/components/progress" element={<ProgressDemo />} />
            <Route path="/components/qr-code" element={<QrCodeDemo />} />
            <Route path="/components/circular-progress" element={<CircularProgressDemo />} />
            <Route path="/components/otp-input" element={<OtpInputDemo />} />
            <Route path="/components/password-input" element={<PasswordInputDemo />} />
            <Route
              path="/components/password-strength-meter"
              element={<PasswordStrengthMeterDemo />}
            />
            <Route path="/components/phone-input" element={<PhoneInputDemo />} />
            <Route path="/components/money-input" element={<MoneyInputDemo />} />
            <Route path="/components/number-field" element={<NumberFieldDemo />} />
            <Route path="/components/currency-select" element={<CurrencySelectDemo />} />
            <Route path="/components/select" element={<SelectDemo />} />
            <Route path="/components/setting-row" element={<SettingRowDemo />} />
            <Route path="/components/skeleton" element={<SkeletonDemo />} />
            <Route path="/components/slider" element={<SliderDemo />} />
            <Route path="/components/sortable" element={<SortableDemo />} />
            <Route path="/components/sortable-group" element={<SortableGroupDemo />} />
            <Route path="/components/pill-menu" element={<PillMenuDemo />} />
            <Route path="/components/switch" element={<SwitchDemo />} />
            <Route path="/components/table" element={<TableDemo />} />
            <Route path="/components/card" element={<CardDemo />} />
            <Route path="/components/code" element={<CodeDemo />} />
            <Route path="/components/code-block" element={<CodeBlockDemo />} />
            <Route path="/components/code-input" element={<CodeInputDemo />} />
            <Route path="/components/diff-view" element={<DiffViewDemo />} />
            <Route path="/components/highlighted-text" element={<HighlightedTextDemo />} />
            <Route path="/components/text" element={<TextDemo />} />
            <Route path="/components/rich-text" element={<RichTextDemo />} />
            <Route path="/components/rich-text-editor" element={<RichTextEditorDemo />} />
            <Route path="/components/title" element={<TitleDemo />} />
            <Route path="/components/timeline" element={<TimelineDemo />} />
            <Route path="/components/stage-path" element={<StagePathDemo />} />
            <Route path="/components/widget-preview" element={<WidgetPreviewDemo />} />
            <Route path="/components/catalog-picker" element={<CatalogPickerDemo />} />
            <Route path="/components/dashboard-widget" element={<DashboardWidgetDemo />} />
            <Route path="/components/stat-group" element={<StatGroupDemo />} />
            <Route path="/components/chart" element={<ChartDemo />} />
            <Route path="/components/funnel-chart" element={<FunnelChartDemo />} />
            <Route path="/components/donut-chart" element={<DonutChartDemo />} />
            <Route path="/components/chart-sync" element={<ChartSyncDemo />} />
            <Route path="/components/lane-chart" element={<LaneChartDemo />} />
            <Route path="/components/scatter-chart" element={<ScatterChartDemo />} />
            <Route path="/components/heatmap" element={<HeatmapDemo />} />
            <Route path="/components/sparkline" element={<SparklineDemo />} />
            <Route path="/components/tree-view" element={<TreeViewDemo />} />
            <Route path="/components/thread" element={<ThreadDemo />} />
            <Route path="/components/checkbox" element={<CheckboxDemo />} />
            <Route path="/components/field" element={<FieldDemo />} />
            <Route path="/components/form-row" element={<FormRowDemo />} />
            <Route path="/components/form-section" element={<FormSectionDemo />} />
            <Route path="/components/color-picker" element={<ColorPickerDemo />} />
            <Route path="/components/icon-picker" element={<IconPickerDemo />} />
            <Route path="/components/stack" element={<StackDemo />} />
            <Route path="/components/cluster" element={<ClusterDemo />} />
            <Route path="/components/avatar" element={<AvatarDemo />} />
            <Route path="/components/badge" element={<BadgeDemo />} />
            <Route path="/components/entity-chip" element={<EntityChipDemo />} />
            <Route path="/components/dot" element={<DotDemo />} />
            <Route path="/components/brand-icon" element={<BrandIconDemo />} />
            <Route path="/components/logo" element={<LogoDemo />} />
            <Route path="/components/table-of-contents" element={<TableOfContentsDemo />} />
            <Route path="/components/tabs" element={<TabsDemo />} />
            <Route path="/components/tab-nav" element={<TabNavDemo />} />
            <Route path="/components/dropdown-menu" element={<DropdownMenuDemo />} />
            <Route path="/components/tooltip" element={<TooltipDemo />} />
            <Route path="/components/modal" element={<ModalDemo />} />
            <Route path="/components/lightbox" element={<LightboxDemo />} />
            <Route path="/components/options-picker" element={<OptionsPickerDemo />} />
            <Route path="/components/emoji-picker" element={<EmojiPickerDemo />} />
            <Route path="/components/page" element={<PageDemo />} />
            <Route path="/components/palette" element={<PaletteDemo />} />
            <Route path="/components/page-header" element={<PageHeaderDemo />} />
            <Route path="/components/popover" element={<PopoverDemo />} />
            <Route path="/components/tour" element={<TourDemo />} />
            <Route path="/components/radio" element={<RadioDemo />} />
            <Route path="/components/calendar" element={<CalendarDemo />} />
            <Route path="/components/confirmation-popover" element={<ConfirmationPopoverDemo />} />
            <Route path="/components/app-layout" element={<AppLayoutDemo />} />
            <Route path="/components/constrain" element={<ConstrainDemo />} />
            <Route path="/components/indent" element={<IndentDemo />} />
            <Route path="/components/datatable" element={<DataTableDemo />} />
            <Route path="/components/definition-list" element={<DefinitionListDemo />} />
            <Route path="/components/list" element={<ListDemo />} />
            <Route path="/components/empty-state" element={<EmptyStateDemo />} />
            <Route path="/components/error-state" element={<ErrorStateDemo />} />
            <Route path="/components/screen" element={<ScreenDemo />} />
            <Route path="/components/file-upload" element={<FileUploadDemo />} />
            <Route path="/components/filter-chip" element={<FilterChipDemo />} />
            <Route path="/components/flow-canvas" element={<FlowCanvasDemo />} />
            <Route path="/components/dashboard-canvas" element={<DashboardCanvasDemo />} />
            <Route path="/components/date-tile" element={<DateTileDemo />} />
            <Route path="/components/icon-tile" element={<IconTileDemo />} />
            <Route path="/components/image" element={<ImageDemo />} />
            <Route path="/components/media-tile" element={<MediaTileDemo />} />
            <Route path="/components/image-crop" element={<ImageCropDemo />} />
            <Route path="/components/divider" element={<DividerDemo />} />
            <Route path="/components/drawer" element={<DrawerDemo />} />
            <Route path="/components/grid" element={<GridDemo />} />
            <Route path="/components/split" element={<SplitDemo />} />
            <Route path="/components/tool-windows" element={<ToolWindowsDemo />} />
            <Route path="/components/sticky" element={<StickyDemo />} />
            <Route path="/components/scroll-area" element={<ScrollAreaDemo />} />
            <Route path="/components/masonry" element={<MasonryDemo />} />
            <Route path="/components/link" element={<LinkDemo />} />
            <Route path="/components/link-card" element={<LinkCardDemo />} />
            <Route path="/components/rail" element={<RailDemo />} />
            <Route path="/components/topbar" element={<TopBarDemo />} />
            <Route path="/components/textarea" element={<TextareaDemo />} />
            <Route path="/components/timefield" element={<TimeFieldDemo />} />
            <Route path="/components/date-strip" element={<DateStripDemo />} />
            <Route path="/components/slot-grid" element={<SlotGridDemo />} />
            <Route path="/components/chat-bubble" element={<ChatBubbleDemo />} />
            <Route path="/components/chat-launcher" element={<ChatLauncherDemo />} />
            <Route path="/components/toast" element={<ToastDemo />} />
            <Route path="/components/highlight" element={<HighlightDemo />} />
          </Routes>
        </AppShell>
      </BrowserRouter>
    </AppProvider>
  );
}
